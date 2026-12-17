using System;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

class Smoke {
    static Desktop ui;
    static string output;
    static T Find<T>(string name){return (T)ui.Window.FindName(name);}
    static void Set(string name,string text){Find<TextBox>(name).Text=text;}
    static void Select(string name){Find<RadioButton>(name).IsChecked=true;}
    static void Run() {
        Find<Button>("Run").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        var end=DateTime.UtcNow.AddMinutes(5);
        while(!Find<Button>("History").IsEnabled) {
            if(DateTime.UtcNow>end)throw new Exception("Timeout");
            ui.Window.Dispatcher.Invoke(DispatcherPriority.Background,new Action(()=>{}));
            System.Threading.Thread.Sleep(15);
        }
        var status=Find<TextBlock>("Status").Text;
        Console.WriteLine(status+" | "+Find<TextBlock>("Detail").Text+" | "+ui.LastReport);
        if(status=="Could not finish" || (Find<RadioButton>("Create").IsChecked!=true && !File.Exists(ui.LastReport))) throw new Exception("Desktop test failed");
    }
    static void Render() {
        var view=(ScrollViewer)ui.Window.Content;
        view.Background=ui.Window.Background;
        var size=new Size(832,704);
        view.Measure(size);view.Arrange(new Rect(size));view.UpdateLayout();
        var bitmap=new RenderTargetBitmap(832,704,96,96,PixelFormats.Pbgra32);
        bitmap.Render(view);
        var png=new PngBitmapEncoder();
        png.Frames.Add(BitmapFrame.Create(bitmap));
        using(var file=File.Create(Path.Combine(output,"desktop.png"))) png.Save(file);
    }
    [STAThread]
    static int Main(string[] args) {
        try {
            new Application();
            System.Threading.SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            output=Path.GetFullPath(args[0]);
            Directory.CreateDirectory(output);
            ui=new Desktop(output);
            if(args.Length>=3) {
                Set("First",args[1]);Set("Second",args[2]);Set("Widths","390, 1280");
                if(args.Length>3)Select(args[3]);
                Select("Both");
                Run();
                Render();
                return 0;
            }
            Find<Button>("Demo").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            Run();
            var html=File.ReadAllText(ui.LastReport);
            if(!html.Contains("covered-control") || !html.Contains("\"theme\":\"dark\"") ||
                !Find<TextBlock>("Status").Text.StartsWith("3 new")) throw new Exception("Missing controlled regression");
            Render();
            var source=Find<TextBox>("First").Text;
            Select("Create"); Set("First","reference"); Set("Second",source);Set("Widths","768");Run();
            Select("Replay"); Set("First","reference");Set("Second",source);Run();
            if(!Find<TextBlock>("Detail").Text.StartsWith("0 of 2")) throw new Exception("Baseline mismatch");
            return 0;
        } catch(Exception e) {Console.Error.WriteLine(e);return 1;}
    }
}
