using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Diagnostics;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using Microsoft.Win32;

static class Program {
 const string ReleaseBaseUrl="https://dsiqke8d1w5q2zz5.github.io/jijdspwl3115djsjlp/01-crm/";
 static bool PreviewMode;
 static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CRM-BuyerHelper");
 static readonly string Settings=Path.Combine(Root,"install-path.txt");
 const string Protocol="crm-buyer-helper";
 const string UpdaterVersion="1.0.6";
 static readonly HashSet<string> Allowed=new HashSet<string>(new[]{"manifest.json","background.js","bridge.js","popup.html","popup.js","read.js","read591.js","pagination.js","areas.js","match-engine.js","storage.js","acorn.js","ACORN-LICENSE.txt","detail-parser.html","detail-parser.js","search-host.html"},StringComparer.Ordinal);
 [STAThread] static int Main(string[] args) {
  if(args.Length==2&&args[0]=="--register-launcher"){try{File.WriteAllText(args[1],"REGISTERED "+RegisterLauncher());return 0;}catch(Exception e){File.WriteAllText(args[1],e.ToString());return 1;}}
  if(args.Length==2&&args[0]=="--protocol-test"){try{ProtocolTest(args[1]);return 0;}catch(Exception e){File.WriteAllText(args[1],e.ToString());return 1;}}
  if(args.Length==3&&args[0]=="--picker-test"){try{ModernFolderPicker.Test(args[1]);File.WriteAllText(args[2],"PASS native IFileDialog folder mode, filesystem restriction, Unicode path roundtrip and initial folder");return 0;}catch(Exception e){File.WriteAllText(args[2],e.ToString());return 1;}}

  if(args.Length==3&&args[0]=="--install-test"){try{var version=InstallRelease(args[1]);File.WriteAllText(args[2],"PASS real HTTPS download, manifest version, SHA256, extraction and install: "+version);return 0;}catch(Exception e){File.WriteAllText(args[2],e.ToString());return 1;}}

  if(args.Length==4&&args[0]=="--verify-package"){try{var files=ReadPackage(File.ReadAllBytes(args[1]),args[2]);File.WriteAllText(args[3],"PASS actual release package: "+files.Count+" files");return 0;}catch(Exception e){File.WriteAllText(args[3],e.ToString());return 1;}}
  if(args.Length==2&&args[0]=="--self-test") {try{SelfTest(args[1]);return 0;}catch(Exception e){File.WriteAllText(args[1],e.ToString());return 1;}}
  Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);if(args.Length==2&&args[0]=="--preview"){PreviewMode=true;using(var form=new Updater())using(var bitmap=new System.Drawing.Bitmap(form.Width,form.Height)){form.ShowInTaskbar=false;form.StartPosition=FormStartPosition.Manual;form.Location=new System.Drawing.Point(-10000,-10000);form.Show();Application.DoEvents();form.DrawToBitmap(bitmap,new System.Drawing.Rectangle(0,0,form.Width,form.Height));bitmap.Save(args[1]);}return 0;}
  if(args.Length!=0&&(args.Length!=1||!IsUpdateLink(args[0]))){MessageBox.Show("更新連結不正確，請從房仲管家開啟。");return 1;}
  bool created;using(var mutex=new System.Threading.Mutex(true,"Local\\CRM-BuyerHelper-Updater",out created)){if(!created){MessageBox.Show("更新工具已經開啟。");return 0;}try{RegisterLauncher();}catch(Exception e){MessageBox.Show("無法設定網頁直接更新："+e.Message);return 1;}Application.Run(new Updater());}return 0;
 }
 // Keep the user's original EXE beside the helper when launched from that folder.
 // A downloaded copy still gets a persistent location outside Downloads.
 static bool HasAdjacentHelper(string executable){return File.Exists(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(executable)),"房仲管家搜尋助手","manifest.json"));}
 [DllImport("shell32.dll")] static extern void SHChangeNotify(uint eventId,uint flags,IntPtr item1,IntPtr item2);
 [DllImport("shlwapi.dll",CharSet=CharSet.Unicode)] static extern uint AssocQueryString(uint flags,uint value,string association,string extra,StringBuilder output,ref uint length);
 static string AssociationValue(uint value){uint length=32768;var output=new StringBuilder((int)length);uint result=AssocQueryString(0x1000,value,Protocol,null,output,ref length);if(result!=0||output.Length==0)throw new Exception("Windows 尚未辨識更新工具的啟動連結（"+result.ToString("X8")+"）。請直接從檔案總管開啟此 EXE 再試一次。");return output.ToString();}
 static string RegisterLauncher(){
  var launcher=HasAdjacentHelper(Application.ExecutablePath)?Path.GetFullPath(Application.ExecutablePath):CopyLauncher(Path.Combine(Root,"updater-"+UpdaterVersion));
  using(var key=Registry.CurrentUser.CreateSubKey(@"Software\Classes\"+Protocol)){WriteProtocol(key,launcher);key.Flush();}
  SHChangeNotify(0x08000000,0,IntPtr.Zero,IntPtr.Zero);
  var executable=AssociationValue(2);var displayName=AssociationValue(4);
  if(!String.Equals(Path.GetFullPath(executable),launcher,StringComparison.OrdinalIgnoreCase))throw new Exception("Windows 的更新連結仍指向其他程式，請直接從檔案總管開啟新版 EXE 修復。");
  Directory.CreateDirectory(Root);File.WriteAllText(Path.Combine(Root,"launcher-registration.txt"),DateTime.Now.ToString("s")+"\r\nUpdater "+UpdaterVersion+"\r\n"+launcher+"\r\nWindows association verified: "+displayName+"\r\nBrowser launch still requires browser confirmation.");
  return launcher;
 }
 static bool IsUpdateLink(string value){return String.Equals(value,Protocol+"://update",StringComparison.OrdinalIgnoreCase)||String.Equals(value,Protocol+"://update/",StringComparison.OrdinalIgnoreCase);}
 static string CopyLauncher(string directory){directory=Path.GetFullPath(directory);Directory.CreateDirectory(directory);if((File.GetAttributes(directory)&FileAttributes.ReparsePoint)!=0)throw new Exception("更新工具位置不可使用連結資料夾。");string target=Path.Combine(directory,"BuyerHelperUpdater.exe"),source=Application.ExecutablePath;if(File.Exists(target)&&(File.GetAttributes(target)&FileAttributes.ReparsePoint)!=0)throw new Exception("更新工具不可使用連結檔案。");if(!String.Equals(Path.GetFullPath(source),target,StringComparison.OrdinalIgnoreCase)&&(!File.Exists(target)||Hash(File.ReadAllBytes(target))!=Hash(File.ReadAllBytes(source))))File.Copy(source,target,true);return target;}
 static string ProtocolCommand(string launcher){return "\""+Path.GetFullPath(launcher)+"\" \"%1\"";}
 static void WriteProtocol(RegistryKey key,string launcher){key.SetValue("","URL:CRM Buyer Helper Update");key.SetValue("URL Protocol","");using(var command=key.CreateSubKey(@"shell\open\command"))command.SetValue("",ProtocolCommand(launcher));}
 static void ProtocolTest(string report){foreach(var value in new[]{Protocol+"://update",Protocol+"://update/","CRM-BUYER-HELPER://UPDATE"})if(!IsUpdateLink(value))throw new Exception("Valid link rejected");foreach(var value in new[]{"https://example.com",Protocol+"://update?url=https://example.com",Protocol+"://other",Protocol+"://update/evil",Protocol+"://update#x",Protocol+"://update\" --install-test x y"})if(IsUpdateLink(value))throw new Exception("Unexpected command accepted");var directory=Path.Combine(Path.GetDirectoryName(Path.GetFullPath(report)),"protocol 測試 "+Guid.NewGuid().ToString("N"));var launcher=CopyLauncher(directory);if(Hash(File.ReadAllBytes(launcher))!=Hash(File.ReadAllBytes(Application.ExecutablePath)))throw new Exception("Persistent launcher differs");var keyPath=@"Software\CRM-BuyerHelper-Tests\"+Guid.NewGuid().ToString("N");try{using(var key=Registry.CurrentUser.CreateSubKey(keyPath)){WriteProtocol(key,launcher);WriteProtocol(key,launcher);if(key.GetValue("URL Protocol",null)==null||Convert.ToString(key.GetValue("URL Protocol"))!="")throw new Exception("Protocol flag missing");using(var command=key.OpenSubKey(@"shell\open\command")){if(Convert.ToString(command.GetValue(""))!="\""+launcher+"\" \"%1\"")throw new Exception("Command quoting failed");}}}finally{Registry.CurrentUser.DeleteSubKeyTree(keyPath,false);}File.WriteAllText(report,"PASS exact update URI validation, hostile URI rejection, persistent Unicode/space-path launcher copy, per-user registry command and idempotent registration; real protocol registration unchanged.");}
 static byte[] Download(string url) {ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;Uri uri;if(!Uri.TryCreate(url,UriKind.Absolute,out uri)||uri.Scheme!="https"||uri.Host!="dsiqke8d1w5q2zz5.github.io")throw new Exception("更新網址格式不正確，請下載新版更新工具。");var req=(HttpWebRequest)WebRequest.Create(uri);req.Timeout=45000;req.ReadWriteTimeout=45000;using(var res=req.GetResponse())using(var input=res.GetResponseStream())using(var output=new MemoryStream()){byte[] buffer=new byte[8192];int n;while((n=input.Read(buffer,0,buffer.Length))>0){output.Write(buffer,0,n);if(output.Length>12*1024*1024)throw new Exception("更新檔過大，已停止。");}return output.ToArray();}}
 static string InstallRelease(string target){var j=new JavaScriptSerializer();var meta=j.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(Download(Program.ReleaseBaseUrl+"downloads/buyer-helper-release.json?t="+DateTime.UtcNow.Ticks)));string v=(string)meta["version"],sha=(string)meta["sha256"];Version parsed;if(!Version.TryParse(v,out parsed))throw new Exception("版本資訊不正確。");var files=ReadPackage(Download(Program.ReleaseBaseUrl+"downloads/buyer-search-helper.zip?v="+v),sha);var manifest=j.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(files["manifest.json"]));if((string)manifest["version"]!=v)throw new Exception("版本與檔案不一致。");Install(files,target);return v;}
 static string Hash(byte[] bytes){using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();}
 static Dictionary<string,byte[]> ReadPackage(byte[] bytes,string sha){if(!String.Equals(Hash(bytes),sha,StringComparison.OrdinalIgnoreCase))throw new Exception("下載檔案校驗失敗，原助手保持不變。");var files=new Dictionary<string,byte[]>();long total=0;using(var stream=new MemoryStream(bytes))using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){foreach(var entry in zip.Entries){if(!Allowed.Contains(entry.FullName)||files.ContainsKey(entry.FullName))throw new Exception("更新檔包含非預期路徑，已停止。");total+=entry.Length;if(total>12*1024*1024)throw new Exception("解壓縮資料過大。");using(var input=entry.Open())using(var output=new MemoryStream()){input.CopyTo(output);files.Add(entry.FullName,output.ToArray());}}}if(!Allowed.SetEquals(files.Keys))throw new Exception("更新檔不完整，原助手保持不變。");return files;}
 static Version HelperVersion(byte[] json){
  var m=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(json).TrimStart((char)0xfeff));
  Version v;
  if(!Version.TryParse((string)m["version"],out v))throw new Exception("無法確認助手版本，已停止更新。");
  return v;
 }
 static void Install(Dictionary<string,byte[]> files,string target){target=Path.GetFullPath(target);Directory.CreateDirectory(target);if((File.GetAttributes(target)&FileAttributes.ReparsePoint)!=0)throw new Exception("請選擇一般資料夾，不使用連結資料夾。");var backup=new Dictionary<string,byte[]>();var changed=new List<string>();foreach(var name in files.Keys){var file=Path.Combine(target,name);if(Directory.Exists(file))throw new Exception("目標位置存在同名資料夾，已停止。");if(File.Exists(file)&&(File.GetAttributes(file)&FileAttributes.ReadOnly)!=0)throw new Exception("助手檔案為唯讀，請先解除唯讀。");if(File.Exists(file)&&(File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)throw new Exception("助手資料夾包含連結檔案，已停止。");backup[name]=File.Exists(file)?File.ReadAllBytes(file):null;}
 var current=backup["manifest.json"];
 if(current!=null){
  var local=HelperVersion(current);var incoming=HelperVersion(files["manifest.json"]);
  if(local.CompareTo(incoming)>0)throw new InvalidOperationException("已保留本機助手 "+local+"，下載版本 "+incoming+" 較舊，已阻止降版。");
 }

  try{foreach(var item in files){var file=Path.Combine(target,item.Key);changed.Add(item.Key);File.WriteAllBytes(file,item.Value);}}
  catch{foreach(var name in changed){var file=Path.Combine(target,name);if(backup[name]==null)File.Delete(file);else File.WriteAllBytes(file,backup[name]);}throw;}
 }
 static string Chrome(){var paths=new[]{Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Google\\Chrome\\Application\\chrome.exe"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Google\\Chrome\\Application\\chrome.exe"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Google\\Chrome\\Application\\chrome.exe")};return paths.FirstOrDefault(File.Exists);}
 static void OpenChrome(string url){var chrome=Chrome();if(chrome==null)throw new Exception("找不到 Chrome，請先安裝 Chrome。");Process.Start(new ProcessStartInfo(chrome,"\""+url+"\""){UseShellExecute=true});}
 class Updater:Form {
  TextBox status;Button fresh,existing,extensions,folder;string target;bool busy;
  public Updater(){Text="房仲管家・助手更新工具 "+UpdaterVersion;Width=650;Height=430;StartPosition=FormStartPosition.CenterScreen;Font=new System.Drawing.Font("Microsoft JhengHei",11);FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;
   status=new TextBox{Left=24,Top=24,Width=580,Height=190,Multiline=true,ReadOnly=true,TabStop=false,ScrollBars=ScrollBars.Vertical,BorderStyle=BorderStyle.None,Text="選擇資料夾時，可雙擊進入，也可在上方網址列貼上路徑。\r\n沒有原檔案：選空白資料夾即可下載完整助手。\r\n\r\n已有助手：選原本的助手資料夾，保留原設定。\r\n以後可從網頁「更多選項 → 更新小助手」直接啟動更新。"};Controls.Add(status);
   fresh=new Button{Left=24,Top=228,Width=180,Height=42,Text="選擇資料夾安裝"};existing=new Button{Left=220,Top=228,Width=250,Height=42,Text="更換／更新助手資料夾"};Controls.Add(fresh);Controls.Add(existing);
   extensions=new Button{Left=24,Top=288,Width=250,Height=42,Text="開啟 Chrome 擴充功能"};folder=new Button{Left=290,Top=288,Width=180,Height=42,Text="開啟助手資料夾"};Controls.Add(extensions);Controls.Add(folder);extensions.Click+=(s,e)=>{try{OpenChrome("chrome://extensions/");}catch(Exception ex){MessageBox.Show(ex.Message);}};folder.Click+=(s,e)=>{if(target!=null&&Directory.Exists(target))Process.Start("explorer.exe","\""+target+"\"");};
   fresh.Click+=async(s,e)=>{if(ChooseFolder())await RunUpdate();};existing.Click+=async(s,e)=>{if(ChooseFolder())await RunUpdate();};
   Shown+=async(s,e)=>{if(PreviewMode)return;if(File.Exists(Settings)){target=File.ReadAllText(Settings).Trim();if(Directory.Exists(target)&&File.Exists(Path.Combine(target,"manifest.json")))await RunUpdate();else status.Text="原安裝位置找不到，請重新選擇助手資料夾。";}};FormClosing+=(s,e)=>{if(busy){e.Cancel=true;status.Text="正在更新檔案，完成後即可關閉。";}};
  }
  bool ChooseFolder(){try{var chosen=ModernFolderPicker.Pick(Handle,target);if(chosen==null)return false;var manifest=Path.Combine(chosen,"manifest.json");if(Directory.GetFileSystemEntries(chosen).Length>0&&(!File.Exists(manifest)||!File.ReadAllText(manifest).Contains("房仲管家"))){MessageBox.Show("請選空白資料夾或房仲管家助手資料夾，避免覆蓋其他檔案。");return false;}target=chosen;return true;}catch(Exception e){MessageBox.Show("無法選取資料夾："+e.Message);return false;}}
  async Task RunUpdate(){if(busy)return;bool closeAfterUpdate=false;bool returningInstall=CanAutoClose(target);busy=true;fresh.Enabled=existing.Enabled=false;status.Text="正在取得更新資訊及驗證檔案…";try{var version=await Task.Run(()=>{return InstallRelease(target);});Directory.CreateDirectory(Root);File.WriteAllText(Settings,target);status.Text="助手檔案已更新至 "+version+"。\r\n\r\n第一次：開啟擴充功能 → 開發人員模式 → 載入未封裝項目，選下方資料夾。\r\n舊版 1.1：請最後一次按重新載入。新版已連接時會自動重新載入；搜尋中會延後。\r\n"+target;try{OpenChrome(Program.ReleaseBaseUrl+"?helper-update="+version);closeAfterUpdate=returningInstall;}catch(Exception ex){status.Text+="\r\n"+ex.Message;}}
   catch(Exception e){status.Text="更新未完成："+e.Message+"\r\n尚未完成安裝，請保留此訊息以便確認原因。";}finally{busy=false;fresh.Enabled=existing.Enabled=true;}if(closeAfterUpdate)Close();}
 }
 static bool CanAutoClose(string target){try{var manifest=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(target,"manifest.json")));Version version;return manifest.ContainsKey("name")&&Convert.ToString(manifest["name"]).Contains("房仲管家")&&Version.TryParse(Convert.ToString(manifest["version"]),out version)&&version>=new Version(1,2);}catch{return false;}}
 static void SelfTest(string report){var root=Path.Combine(Path.GetDirectoryName(Path.GetFullPath(report)),"updater-test-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);var data=new Dictionary<string,byte[]>();foreach(var name in Allowed)data[name]=Encoding.UTF8.GetBytes(name=="manifest.json"?"{\"version\":\"1.2.0\"}":"test");byte[] bytes;using(var stream=new MemoryStream()){using(var zip=new ZipArchive(stream,ZipArchiveMode.Create,true)){foreach(var item in data){using(var output=zip.CreateEntry(item.Key).Open())output.Write(item.Value,0,item.Value.Length);}}bytes=stream.ToArray();}var files=ReadPackage(bytes,Hash(bytes));Install(files,root);if(!File.Exists(Path.Combine(root,"manifest.json")))throw new Exception("install failed");if(CanAutoClose(root))throw new Exception("Incomplete installation must stay open");File.WriteAllText(Path.Combine(root,"manifest.json"),"{\"name\":\"房仲管家助手\",\"version\":\"1.2.26\"}");if(!CanAutoClose(root))throw new Exception("Existing installation should close");File.WriteAllText(Path.Combine(root,"manifest.json"),"{\"name\":\"房仲管家助手\",\"version\":\"1.1\"}");if(CanAutoClose(root))throw new Exception("Legacy installation must stay open");bool rejected=false;try{ReadPackage(bytes,"bad hash");}catch{rejected=true;}if(!rejected)throw new Exception("hash accepted");using(var stream=new MemoryStream()){using(var zip=new ZipArchive(stream,ZipArchiveMode.Create,true)){using(var writer=new StreamWriter(zip.CreateEntry("../escape.js").Open()))writer.Write("bad");}bytes=stream.ToArray();}rejected=false;try{ReadPackage(bytes,Hash(bytes));}catch{rejected=true;}if(!rejected)throw new Exception("path traversal accepted");File.WriteAllText(report,"PASS package completeness, digest mismatch rejection, path traversal rejection and installation into isolated test folder: "+root);}
}

static class ModernFolderPicker {
 const uint Options=0x20|0x40|0x800|0x02000000; // Pick folders, filesystem, existing path, no MRU updates.
 [ComImport,Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]class FileOpenDialog {}
 [ComImport,Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface IFileDialog {
  [PreserveSig]int Show(IntPtr owner);
  void SetFileTypes(uint count,IntPtr types);void SetFileTypeIndex(uint index);void GetFileTypeIndex(out uint index);
  void Advise(IntPtr events,out uint cookie);void Unadvise(uint cookie);
  void SetOptions(uint options);void GetOptions(out uint options);
  void SetDefaultFolder(IShellItem item);void SetFolder(IShellItem item);void GetFolder(out IShellItem item);void GetCurrentSelection(out IShellItem item);
  void SetFileName([MarshalAs(UnmanagedType.LPWStr)]string name);void GetFileName(out IntPtr name);
  void SetTitle([MarshalAs(UnmanagedType.LPWStr)]string title);void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)]string label);void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)]string label);
  void GetResult(out IShellItem item);
 }
 [ComImport,Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface IShellItem {
  void BindToHandler(IntPtr context,ref Guid handler,ref Guid iid,out IntPtr result);void GetParent(out IShellItem parent);
  void GetDisplayName(uint kind,out IntPtr name);void GetAttributes(uint mask,out uint attributes);void Compare(IShellItem other,uint hint,out int order);
 }
 [DllImport("shell32.dll",CharSet=CharSet.Unicode,PreserveSig=false)]static extern void SHCreateItemFromParsingName(string path,IntPtr context,ref Guid iid,out IShellItem item);
 static IFileDialog Create(string initial){var dialog=(IFileDialog)new FileOpenDialog();try{dialog.SetOptions(Options);dialog.SetTitle("選擇助手資料夾：可雙擊進入，或在網址列貼上路徑");dialog.SetOkButtonLabel("選擇此資料夾");if(!String.IsNullOrEmpty(initial)&&Directory.Exists(initial)){IShellItem item;var iid=typeof(IShellItem).GUID;SHCreateItemFromParsingName(initial,IntPtr.Zero,ref iid,out item);try{dialog.SetFolder(item);}finally{Marshal.ReleaseComObject(item);}}return dialog;}catch{Marshal.ReleaseComObject(dialog);throw;}}
 static string PathOf(IShellItem item){IntPtr value;item.GetDisplayName(0x80058000,out value);try{return Marshal.PtrToStringUni(value);}finally{Marshal.FreeCoTaskMem(value);}}
 public static string Pick(IntPtr owner,string initial){var dialog=Create(initial);try{var result=dialog.Show(owner);if(result==unchecked((int)0x800704C7))return null;Marshal.ThrowExceptionForHR(result);IShellItem item;dialog.GetResult(out item);try{return PathOf(item);}finally{Marshal.ReleaseComObject(item);}}finally{Marshal.ReleaseComObject(dialog);}}
 public static void Test(string path){var dialog=Create(Path.GetFullPath(path));try{uint flags;dialog.GetOptions(out flags);if((flags&Options)!=Options)throw new Exception("Folder options missing");IShellItem item;dialog.GetFolder(out item);try{if(!String.Equals(Path.GetFullPath(PathOf(item)).TrimEnd('\\'),Path.GetFullPath(path).TrimEnd('\\'),StringComparison.OrdinalIgnoreCase))throw new Exception("Folder roundtrip failed");}finally{Marshal.ReleaseComObject(item);}}finally{Marshal.ReleaseComObject(dialog);}}
}
