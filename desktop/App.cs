using System;
using System.IO;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using Microsoft.Win32;

public class Desktop {
    static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    readonly string root, history, baselines;
    public readonly Window Window;
    public string LastReport {get; private set;}
    Process child;
    bool cancelled;
    T Get<T>(string name) where T:FrameworkElement { return (T)Window.FindName(name); }
    bool On(string name) { return Get<RadioButton>(name).IsChecked == true; }
    string Field(string name) { return Get<TextBox>(name).Text.Trim(); }
    void Set(string name, string value) { Get<TextBox>(name).Text=value; }
    void Label(string name, string value) { Get<TextBlock>(name).Text=value; }
    void Click(string name, Action action) { Get<Button>(name).Click += delegate {action();}; }
    void Status(string text, string detail, bool error=false) {
        Label("Status",text);
        Get<TextBlock>("Status").Foreground = new SolidColorBrush(error ? Color.FromRgb(255,148,171) : Color.FromRgb(104,227,202));
        Label("Detail",detail);
    }
    public Desktop(string folder) {
        root=folder;
        history=Path.Combine(root,".viewportdelta","history");
        baselines=Path.Combine(root,".viewportdelta","baselines");
        var assembly=typeof(Desktop).Assembly;
        using(var stream=assembly.GetManifestResourceStream("Window.xaml"))
            Window=(Window)XamlReader.Load(stream);
        Label("Version","v"+assembly.GetName().Version.ToString(3));
        foreach(string mode in new[]{"Live","Create","Replay"})
            Get<RadioButton>(mode).Checked += delegate {
                Set("First",""); Set("Second","");
                Get<Button>("Report").Visibility=Visibility.Collapsed;
                Mode();
            };
        Click("PickFirst",()=>Pick("First",On("Replay")));
        Click("PickSecond",()=>Pick("Second",false));
        Click("Demo",()=>{
            Get<RadioButton>("Live").IsChecked=true;
            Get<RadioButton>("Chrome").IsChecked=true;
            Get<RadioButton>("Both").IsChecked=true;
            Get<CheckBox>("Smart").IsChecked=false;
            Set("First",Path.Combine(Home,"examples","before.html"));
            Set("Second",Path.Combine(Home,"examples","after.html"));
            Set("Widths","480, 768, 1280"); Set("ViewHeight","800"); Set("Delay","0");
            Status("Example loaded","Look for the blocked button at 480px and in dark mode at 768px.");
        });
        Click("Run",async ()=>{
            if(child!=null){ Stop(); return; }
            await Execute("run");
        });
        Click("Report",()=>Open(LastReport));
        Click("History",async ()=>await Execute("history"));
        Click("Install",async ()=>{
            if(MessageBox.Show(Window,"Download the Playwright builds of Firefox and WebKit to this Windows user’s browser cache? This requires internet access and several hundred MB of disk space.","Optional browsers",MessageBoxButton.OKCancel)==MessageBoxResult.OK)
                await Execute("install");
        });
        Window.Closing+=delegate {Stop();};
    }
    void Mode() {
        bool create=On("Create"), replay=On("Replay");
        Label("FirstLabel",create?"New baseline name":replay?"Saved baseline name":"Before");
        Label("SecondLabel",create?"Source page":replay?"Compare against":"After");
        Get<Button>("PickFirst").Visibility=create?Visibility.Collapsed:Visibility.Visible;
        Get<StackPanel>("Settings").Visibility=replay?Visibility.Collapsed:Visibility.Visible;
        Label("Help",create?"Use up to 64 letters, numbers, hyphens or underscores. Choose a new name each time.":
            replay?"Choose a saved baseline, then provide the current URL or HTML file.":"Paste trusted web addresses or choose local HTML files.");
        Label("BrowserHint",replay?"Browser, theme and sizes come from the baseline.":"Chromium uses installed Chrome or Edge.");
        Get<Button>("Run").Content=create?"Save baseline  →":"Compare pages  →";
        Status(create?"Ready to capture":"Ready to compare","Reports and screenshots stay on this PC.");
    }
    void Pick(string field,bool baseline) {
        var picker=new OpenFileDialog {Filter=baseline?"Baseline (*.json)|*.json":"HTML pages|*.html;*.htm"};
        if(baseline) {
            if(!Directory.Exists(baselines) || !Directory.EnumerateFiles(baselines,"*.json").Any()){
                Status("No baselines yet","Use Save baseline to capture a reference page first.");return;
            }
            picker.InitialDirectory=baselines;
        }
        if(picker.ShowDialog(Window)!=true) return;
        if(baseline && !String.Equals(Path.GetDirectoryName(picker.FileName),baselines,StringComparison.OrdinalIgnoreCase)){
            Status("Choose a local baseline","Select one from "+baselines,true);return;
        }
        Set(field,baseline?Path.GetFileNameWithoutExtension(picker.FileName):picker.FileName);
    }
    void Stop() {
        if(child==null) return;
        cancelled=true;
        try { if(!child.HasExited) child.Kill(); } catch(InvalidOperationException) {}
    }
    void Open(string file) {
        try {
            if(!File.Exists(file)) throw new IOException("Report file is missing.");
            Process.Start(new ProcessStartInfo(file){UseShellExecute=true});
        } catch(Exception e) {Status("Could not open report",e.Message,true);}
    }
    static string Quote(string text) {
        if(text.IndexOfAny(new[]{'"','\n','\r','\0'})>=0) throw new Exception("Remove quotes and line breaks from your input.");
        return "\""+text+new string('\\',text.Length-text.TrimEnd('\\').Length)+"\"";
    }
    static string Page(string text) {
        Uri url;
        if(Uri.TryCreate(text,UriKind.Absolute,out url) && (url.Scheme=="http" || url.Scheme=="https") && url.UserInfo=="") return text;
        if(Path.IsPathRooted(text) && (File.Exists(text) || Directory.Exists(text))) return text;
        throw new Exception("Use a complete http:// or https:// address without credentials, or browse to an HTML file.");
    }
    string[] Command(string task) {
        string cli=Path.Combine(Home,"src","cli.js");
        if(task=="install") return new[]{Path.Combine(Home,"node_modules","playwright","cli.js"),"install","firefox","webkit"};
        if(task=="history") return new[]{cli,"history"};
        string a=Field("First"),b=Page(Field("Second"));
        if(!On("Live") && !Regex.IsMatch(a,"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")) throw new Exception("Enter a baseline name starting with a letter or number.");
        if(On("Replay")) return new[]{cli,"compare","--baseline",a,"--",b};
        string engine=On("All")?"all":On("Web")?"webkit":On("Fox")?"firefox":"chromium";
        string theme=On("Both")?"both":On("Dark")?"dark":"light";
        var args=new System.Collections.Generic.List<string>{cli,On("Create")?"baseline":"compare",
            "--browsers",engine,"--theme",theme,"--widths",Field("Widths"),"--height",Field("ViewHeight"),"--wait",Field("Delay")};
        if(Get<CheckBox>("Smart").IsChecked==true) args.Add("--smart");
        args.AddRange(new[]{"--",On("Create")?a:Page(a),b});
        return args.ToArray();
    }
    void Busy(bool active) {
        Get<StackPanel>("Form").IsEnabled=Get<Button>("History").IsEnabled=!active;
        Get<ProgressBar>("Busy").Visibility=active?Visibility.Visible:Visibility.Hidden;
        Get<ProgressBar>("Busy").IsIndeterminate=active;
        Get<Button>("Run").Content=active?"Cancel":On("Create")?"Save baseline  →":"Compare pages  →";
    }
    public async Task Execute(string task) {
        if(child!=null) return;
        cancelled=false;
        LastReport=null;
        Get<Button>("Report").Visibility=Visibility.Collapsed;
        try {
            string arguments=String.Join(" ",Command(task).Select(Quote));
            Directory.CreateDirectory(root);
            var info=new ProcessStartInfo(Path.Combine(Home,"node.exe"),arguments) {
                WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardOutput=true,RedirectStandardError=true,
                StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
            };
            info.EnvironmentVariables.Remove("NODE_OPTIONS");
            info.EnvironmentVariables.Remove("NODE_PATH");
            Busy(true);
            Status(task=="install"?"Downloading browsers…":task=="history"?"Loading history…":"Capturing pages…","You can cancel at any time.");
            using(var proc=Process.Start(info)) {
                child=proc;
                var errors=proc.StandardError.ReadToEndAsync();
                var lines=new System.Collections.Generic.List<string>();
                string line;
                while((line=await proc.StandardOutput.ReadLineAsync())!=null) {
                    lines.Add(line);
                    if(Regex.IsMatch(line,@"^(chromium|webkit|firefox) · ")) Label("Detail",line);
                    if(task=="install" && line.StartsWith("Downloading")) Label("Detail",line.Split('\x1b')[0]);
                }
                await Task.Run(()=>proc.WaitForExit());
                string warning=(await errors).Trim();
                if(cancelled){Status("Cancelled","Ready to try again.");return;}
                if(proc.ExitCode!=0 && !(proc.ExitCode==1 && task=="run" && !On("Create"))) {
                    if(warning.Contains("playwright install firefox") || warning.Contains("playwright install webkit"))
                        warning="Select Get Firefox + WebKit to download the optional browsers.";
                    throw new Exception(warning.Length==0?"Check the inputs and installed browsers.":warning.Substring(0,Math.Min(360,warning.Length)));
                }
                if(task=="install"){Status("Browsers installed","Firefox and WebKit are ready.");return;}
                if(task=="run" && On("Create")){Status("Baseline saved",Field("First")+" is ready under Use baseline.");return;}
                string path=Path.GetFullPath(lines.Last());
                if(!String.Equals(Path.GetDirectoryName(path),history,StringComparison.OrdinalIgnoreCase) ||
                    !path.EndsWith(".html") || !File.Exists(path)) throw new IOException("No local report was created.");
                LastReport=path;
                Get<Button>("Report").Visibility=Visibility.Visible;
                if(task=="history"){Status("History ready","Your saved comparisons are available offline.");Open(path);return;}
                var results=lines.Select(s=>Regex.Match(s,@"^\d+px  .*?\((\d+) pixels\)  (\d+) new")).Where(m=>m.Success).ToArray();
                int added=results.Sum(m=>int.Parse(m.Groups[2].Value));
                int changed=results.Count(m=>m.Groups[1].Value!="0");
                Status(added>0?added+" new layout finding"+(added==1?"":"s"):"No new layout findings",
                    changed+" of "+results.Length+" checks changed visually."+ (warning==""?"":" "+warning.Split('\n')[0]),added>0);
            }
        } catch(Exception e) {Status("Could not finish",e.Message,true);}
        finally {child=null;Busy(false);}
    }
    [STAThread]
    public static void Main() {
        var app=new Application();
        var ui=new Desktop(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ViewportDelta"));
        ui.Window.MaxHeight=SystemParameters.WorkArea.Height;
        app.Run(ui.Window);
    }
}
