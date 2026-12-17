// Generate a WiX fragment from the staged runtime. Stable IDs survive upgrades.
import {readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const hash = path => createHash('sha256').update(path).digest('hex').slice(0,28);
const xml = name => name.replaceAll('&','&amp;').replaceAll('"','&quot;');
const ids = [];
function directory(path) {
  return readdirSync(join('build/ViewportDelta',path), {withFileTypes:true}).map(entry => {
    const file = join(path,entry.name);
    const id = hash(file);
    if (entry.isDirectory()) return '<Directory Id="D'+id+'" Name="'+xml(entry.name)+'">'+directory(file)+'</Directory>';
    ids.push(id);
    const fileId = file === 'ViewportDelta.exe' ? 'Launcher' : 'F'+id;
    const guid = createHash('sha256').update('TeamNinja999/ViewportDelta/'+file).digest('hex')
      .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-8$3-9$4-$5');
    return `<Component Id="C${id}" Guid="${guid}" Win64="yes">
      <File Id="${fileId}" Source="ViewportDelta\\${xml(file)}"/>
      <RegistryValue Root="HKCU" Key="Software\\TeamNinja999\\ViewportDelta\\Files" Name="${id}" Type="integer" Value="1" KeyPath="yes"/>
    </Component>`;
  }).join('\n');
}
const content = directory('');
writeFileSync('build/Files.wxs',`<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi"><Fragment>
<DirectoryRef Id="INSTALLDIR">${content}</DirectoryRef>
<ComponentGroup Id="Files">${ids.map(id=>'<ComponentRef Id="C'+id+'"/>').join('')}</ComponentGroup>
</Fragment></Wix>`);
