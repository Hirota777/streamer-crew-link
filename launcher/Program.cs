using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;

// This bootstrap is installed once. ZIP updates only create owned version folders.
static class Program {
 const string Product="streamer-crew-link", Exe="Streamer crew link.exe";
 static readonly string Root=Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory), Versions=Path.Combine(Root,"versions");
 static readonly JsonSerializerOptions Json=new(){PropertyNamingPolicy=JsonNamingPolicy.CamelCase,PropertyNameCaseInsensitive=false};
 static string Data=>Path.GetFullPath(Environment.GetEnvironmentVariable("STREAMER_CREW_LINK_PROFILE")??Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Streamer crew link"));
 static string StateFile=>Path.Combine(Root,"current.json");
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int MessageBox(IntPtr window,string text,string caption,uint flags);
 public static int Main(string[] args){
  try{
   CheckRoot();using var mutex=new Mutex(false,"Local\\SCL-Bootstrap-"+Hash(System.Text.Encoding.UTF8.GetBytes(Root.ToUpperInvariant()))[..24]);
   if(!mutex.WaitOne(0))throw new IOException("更新処理中です。しばらく待ってから起動してください。");
   try{
    if(args.Length==2&&args[0]=="--update")return Update(args[1]);
    if(args.Length==1&&args[0]=="--uninstall"){Uninstall();return 0;}
    if(args.Length!=0)throw new IOException("起動方法を確認してください。");
    var state=EnsureInitial();if(state.Pending){var ok=LaunchPending(state);var active=CurrentState()!.Version;if(!ok||!RuntimeRunning(VersionDir(active)))Start(active,null);return 0;}Start(state.Version,null);return 0;
   }finally{mutex.ReleaseMutex();}
  }catch(Exception e){if(Environment.GetEnvironmentVariable("SCL_BOOTSTRAP_QUIET")!="1")MessageBox(IntPtr.Zero,e.Message,"Streamer crew link",0x10);return 1;}
 }
 static void CheckRoot(){NoLinks(Root);var layout=Read<Layout>(Path.Combine(Root,"bootstrap.json"),4096);if(layout.Schema!=1||layout.Product!=Product||layout.Protocol!=1||!VersionOk(layout.SeedVersion))throw new IOException("起動用ファイルを確認してください。");}
 static Layout LayoutInfo()=>Read<Layout>(Path.Combine(Root,"bootstrap.json"),4096);
 static bool VersionOk(string value)=>value!=null&&Regex.IsMatch(value,@"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")&&value.Split('.').All(x=>int.TryParse(x,out var n)&&n<=65535);
 static int Compare(string a,string b)=>Version.Parse(a).CompareTo(Version.Parse(b));
 static string Hash(byte[] bytes)=>Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
 static string FileHash(string file){using var stream=File.OpenRead(file);return Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();}
 static bool SamePath(string a,string b)=>string.Equals(Path.GetFullPath(a),Path.GetFullPath(b),StringComparison.OrdinalIgnoreCase);
 static bool Inside(string child,string parent)=>Path.GetFullPath(child).StartsWith(Path.TrimEndingDirectorySeparator(Path.GetFullPath(parent))+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase);
 static void NoLinks(string file){var path=Path.GetFullPath(file);while(!string.IsNullOrEmpty(path)){if((File.Exists(path)||Directory.Exists(path))&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException("リンクされた保存先は使用できません。");var next=Path.GetDirectoryName(path);if(next==path)break;path=next??"";}}
 static T Read<T>(string file,long limit){NoLinks(file);if(new FileInfo(file).Length>limit)throw new IOException("ファイルが大きすぎます。");return JsonSerializer.Deserialize<T>(File.ReadAllText(file),Json)??throw new IOException("ファイルを読み込めません。");}
 static void Atomic<T>(string file,T value){NoLinks(file);Directory.CreateDirectory(Path.GetDirectoryName(file)!);var tmp=file+".scl-"+Guid.NewGuid().ToString("N")+".tmp";NoLinks(tmp);using(var stream=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None))JsonSerializer.Serialize(stream,value,Json);try{File.Move(tmp,file,true);}finally{if(File.Exists(tmp))File.Delete(tmp);}}
 static Current? CurrentState(){foreach(var file in new[]{StateFile,StateFile+".backup"})try{var s=Read<Current>(file,4096);if(s.Schema==1&&s.Product==Product&&VersionOk(s.Version)&&(s.Previous==null||VersionOk(s.Previous))){Runtime(s.Version);return s;}}catch{}return null;}
 static bool OwnedState(string file){try{var s=Read<Current>(file,4096);return s.Schema==1&&s.Product==Product&&VersionOk(s.Version);}catch{return false;}}
 static void Save(Current s){
  if(File.Exists(StateFile)&&!OwnedState(StateFile))throw new IOException("起動情報を安全に上書きできません。アプリ専用のフォルダーを使用してください。");
  if(File.Exists(StateFile+".backup")&&!OwnedState(StateFile+".backup"))throw new IOException("復元情報を安全に上書きできません。");
  if(File.Exists(StateFile)){NoLinks(StateFile+".backup");File.Copy(StateFile,StateFile+".backup",true);}Atomic(StateFile,s);
 }
 static string VersionDir(string version){if(!VersionOk(version))throw new IOException("バージョンが不正です。");var dir=Path.Combine(Versions,"app-"+version);NoLinks(dir);return dir;}
 static Manifest Runtime(string version){var dir=VersionDir(version);var m=Read<Manifest>(Path.Combine(dir,"runtime-manifest.json"),2*1024*1024);ValidateManifest(m,version);if(!File.Exists(Path.Combine(dir,Exe)))throw new IOException("本体がありません。");return m;}
 static Current EnsureInitial(){
  var layout=LayoutInfo();var state=CurrentState();if(state==null&&File.Exists(StateFile))throw new IOException("起動情報を確認できません。設定は変更していません。");
  if(state!=null&&Compare(state.Version,layout.SeedVersion)>=0)return state;
  var seed=Path.Combine(Root,"seed.zip");if(!Regex.IsMatch(layout.SeedSha256,@"^[a-f0-9]{64}$")||FileHash(seed)!=layout.SeedSha256)throw new IOException("初回起動ファイルの照合に失敗しました。");
  Extract(seed,layout.SeedVersion);var next=new Current{Version=layout.SeedVersion,Previous=state?.Version,Pending=state!=null};Save(next);return next;
 }
 static string SafeName(string name){
  if(string.IsNullOrEmpty(name)||name.Length>240||name.Contains('\\')||name.StartsWith('/')||name.Contains(':'))throw new IOException("ZIPのパスが不正です。");
  foreach(var part in name.Split('/'))if(part.Length==0||part=="."||part==".."||part.EndsWith('.')||part.EndsWith(' ')||part.IndexOfAny(Path.GetInvalidFileNameChars())>=0||Regex.IsMatch(part,@"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)",RegexOptions.IgnoreCase))throw new IOException("ZIPのファイル名が不正です。");
  return name;
 }
 static void ValidateManifest(Manifest m,string version){
  if(m.Schema!=1||m.Product!=Product||m.Version!=version||m.Files==null||m.Files.Count<1||m.Files.Count>2000)throw new IOException("更新対象の情報が不正です。");
  var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);long total=0;
  foreach(var f in m.Files){SafeName(f.Path);if(f.Path=="runtime-manifest.json"||!names.Add(f.Path)||f.Size<0||f.Size>1024L*1024*1024||!Regex.IsMatch(f.Sha256,@"^[a-f0-9]{64}$"))throw new IOException("更新ファイル一覧が不正です。");total=checked(total+f.Size);}
  if(total>2L*1024*1024*1024||!names.Contains(Exe)||!names.Contains("resources/app.asar"))throw new IOException("このアプリ用の更新ではありません。");
 }
 static void Verify(string dir,Manifest m){foreach(var f in m.Files){var p=Path.GetFullPath(Path.Combine(dir,f.Path.Replace('/',Path.DirectorySeparatorChar)));if(!Inside(p,dir))throw new IOException("更新先が不正です。");NoLinks(p);if(!File.Exists(p)||new FileInfo(p).Length!=f.Size||FileHash(p)!=f.Sha256)throw new IOException("更新ファイルが破損しています: "+f.Path);}}
 static void Extract(string zip,string version){
  NoLinks(zip);using var archive=ZipFile.OpenRead(zip);if(archive.Entries.Count>2001)throw new IOException("ZIPのファイル数が多すぎます。");
  var entries=new Dictionary<string,ZipArchiveEntry>(StringComparer.OrdinalIgnoreCase);
  foreach(var entry in archive.Entries){SafeName(entry.FullName);if(((entry.ExternalAttributes>>16)&0xF000)==0xA000||!entries.TryAdd(entry.FullName,entry))throw new IOException("リンクまたは重複するZIP項目があります。");}
  if(!entries.TryGetValue("runtime-manifest.json",out var manifestEntry)||manifestEntry.Length>2*1024*1024)throw new IOException("更新情報がありません。");
  Manifest m;using(var reader=new StreamReader(manifestEntry.Open()))m=JsonSerializer.Deserialize<Manifest>(reader.ReadToEnd(),Json)??throw new IOException("更新情報が不正です。");ValidateManifest(m,version);
  if(entries.Count!=m.Files.Count+1||m.Files.Any(f=>!entries.TryGetValue(f.Path,out var e)||e.Length!=f.Size))throw new IOException("ZIPとファイル一覧が一致しません。");
  var target=VersionDir(version);if(Directory.Exists(target)){Verify(target,m);return;}
  if(new DriveInfo(Path.GetPathRoot(Root)!).AvailableFreeSpace<m.Files.Sum(f=>f.Size)+64L*1024*1024)throw new IOException("更新先の空き容量が不足しています。");
  Directory.CreateDirectory(Versions);NoLinks(Versions);var stage=Path.Combine(Versions,"stage-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(stage);var written=new List<string>();
  try{
   foreach(var f in m.Files){var dest=Path.GetFullPath(Path.Combine(stage,f.Path.Replace('/',Path.DirectorySeparatorChar)));if(!Inside(dest,stage))throw new IOException("展開先が不正です。");Directory.CreateDirectory(Path.GetDirectoryName(dest)!);NoLinks(dest);using(var input=entries[f.Path].Open())using(var output=new FileStream(dest,FileMode.CreateNew,FileAccess.Write,FileShare.None)){written.Add(dest);var buf=new byte[65536];long size=0;int n;while((n=input.Read(buf))>0){size=checked(size+n);if(size>f.Size)throw new IOException("展開サイズが不正です。");output.Write(buf,0,n);}if(size!=f.Size)throw new IOException("展開サイズが不足しています。");}if(FileHash(dest)!=f.Sha256)throw new IOException("展開後の照合に失敗しました。");}
   var owner=Path.Combine(stage,"runtime-manifest.json");Atomic(owner,m);written.Add(owner);Directory.Move(stage,target);
  }catch{foreach(var file in written)try{NoLinks(file);File.Delete(file);}catch{}RemoveEmpty(stage);throw;}
 }
 static void RemoveEmpty(string dir){if(!Directory.Exists(dir))return;NoLinks(dir);foreach(var child in Directory.EnumerateDirectories(dir))if((File.GetAttributes(child)&FileAttributes.ReparsePoint)==0)RemoveEmpty(child);if(!Directory.EnumerateFileSystemEntries(dir).Any())Directory.Delete(dir);}
 static IEnumerable<string> SafeFiles(string dir){NoLinks(dir);foreach(var file in Directory.EnumerateFiles(dir)){NoLinks(file);yield return file;}foreach(var child in Directory.EnumerateDirectories(dir)){if((File.GetAttributes(child)&FileAttributes.ReparsePoint)!=0){yield return child;continue;}foreach(var file in SafeFiles(child))yield return file;}}
 static void CleanVersion(string version){
  var dir=VersionDir(version);var m=Read<Manifest>(Path.Combine(dir,"runtime-manifest.json"),2*1024*1024);ValidateManifest(m,version);
  foreach(var f in m.Files){var p=Path.Combine(dir,f.Path.Replace('/',Path.DirectorySeparatorChar));try{NoLinks(p);if(File.Exists(p)&&new FileInfo(p).Length==f.Size&&FileHash(p)==f.Sha256)File.Delete(p);}catch(IOException){}catch(UnauthorizedAccessException){}}
  // Unknown or modified files are retained, including their ownership record.
  var remaining=SafeFiles(dir).Where(p=>Path.GetFileName(p)!="runtime-manifest.json").ToArray();
  if(remaining.Length==0)File.Delete(Path.Combine(dir,"runtime-manifest.json"));RemoveEmpty(dir);
 }
 static void CleanupOld(Current state){if(!Directory.Exists(Versions))return;foreach(var dir in Directory.EnumerateDirectories(Versions)){var name=Path.GetFileName(dir);if(!name.StartsWith("app-"))continue;var v=name[4..];if(!VersionOk(v)||v==state.Version||v==state.Previous)continue;try{CleanVersion(v);}catch{}}}
 static Process Start(string version,string? health){
  Runtime(version);var dir=VersionDir(version);var info=new ProcessStartInfo(Path.Combine(dir,Exe)){WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true};
  info.Environment["STREAMER_CREW_LINK_INSTALL_ROOT"]=Root;info.Environment["STREAMER_CREW_LINK_BOOTSTRAP_PROTOCOL"]="1";info.Environment.Remove("STREAMER_CREW_LINK_HEALTH_FILE");if(health!=null)info.Environment["STREAMER_CREW_LINK_HEALTH_FILE"]=health;
  return Process.Start(info)??throw new IOException("アプリを起動できません。");
 }
 static bool LaunchPending(Current state){
  if(state.Health==null){state.Health="health-"+Guid.NewGuid().ToString("N");Save(state);}
  if(!Regex.IsMatch(state.Health,@"^health-[a-f0-9]{32}$"))throw new IOException("起動確認の情報が不正です。");
  var health=Path.Combine(Root,state.Health);NoLinks(health);Process? child=null;bool healthy=File.Exists(health);
  try{
   if(!healthy){
    // A previous helper may have exited while its candidate was still starting.
    // Observe that candidate rather than launching a second, singleton-rejected app.
    if(!RuntimeRunning(VersionDir(state.Version)))try{child=Start(state.Version,health);}catch{}
    var watch=Stopwatch.StartNew();while(watch.ElapsedMilliseconds<60000){
     if(File.Exists(health)){NoLinks(health);healthy=true;break;}
     if(child!=null){if(child.WaitForExit(100))break;}else{if(!RuntimeRunning(VersionDir(state.Version)))break;Thread.Sleep(100);}
    }
   }
   if(!healthy){
    if(child!=null&&!child.HasExited){child.Kill(true);child.WaitForExit(5000);}
    if(RuntimeRunning(VersionDir(state.Version)))throw new IOException("更新版は起動中ですが、起動の確認が完了していません。アプリを閉じてから起動し直してください。");
    WaitRuntimeProcesses(VersionDir(state.Version));
    if(state.Previous==null)throw new IOException("更新版の起動が確認できませんでした。");
    Runtime(state.Previous);Save(new Current{Version=state.Previous});return false;
   }
   // Keep the healthy token until the pointer commit succeeds. A bootstrap crash
   // can resume this commit without launching a second, unconfirmed instance.
   state.Pending=false;Save(state);File.Delete(health);try{CleanupOld(state);}catch{}return true;
  }finally{child?.Dispose();}
 }
 static bool RuntimeRunning(string dir){foreach(var p in Process.GetProcesses()){using(p)try{if(p.Id!=Environment.ProcessId&&p.MainModule?.FileName is string exe&&SamePath(exe,Path.Combine(dir,Exe)))return true;}catch{}}return false;}
 static void CheckJobPath(string job){var updates=Path.Combine(Data,"updates");if(!Inside(job,updates))throw new IOException("更新情報の保存先が不正です。");var folder=Path.GetDirectoryName(Path.GetFullPath(job))!;if(!SamePath(Path.GetDirectoryName(folder)!,updates)||!Regex.IsMatch(Path.GetFileName(folder),@"^download-[a-f0-9-]{36}$")||!Regex.IsMatch(Path.GetFileName(job),@"^job-[a-f0-9-]{36}\.json$"))throw new IOException("更新情報の名前が不正です。");NoLinks(job);}
 static int Update(string jobPath){
  Job? job=null;bool validated=false,afterExit=false;string? oldVersion=null;try{
   CheckJobPath(jobPath);job=Read<Job>(jobPath,128*1024);var folder=Path.GetDirectoryName(Path.GetFullPath(jobPath))!;var attempt=Path.GetFileNameWithoutExtension(jobPath)[4..];
   foreach(var (value,name) in new[]{(job.Started,"started-"+attempt),(job.Ready,"ready-"+attempt),(job.Commit,"commit-"+attempt),(job.Cancel,"cancel-"+attempt),(job.Result,"result-"+attempt+".json")}){if(!SamePath(value,Path.Combine(folder,name)))throw new IOException("更新用の通知先が不正です。");NoLinks(value);}
   if(!SamePath(job.LastResult,Path.Combine(Data,"updates","last-result.json"))||!VersionOk(job.Version)||!Regex.IsMatch(job.Sha256,@"^[a-f0-9]{64}$")||!SamePath(job.Zip,Path.Combine(folder,$"Streamer-crew-link-{job.Version}-update-Windows-x64.zip")))throw new IOException("更新ファイルの指定が不正です。");
   NoLinks(job.LastResult);NoLinks(job.Zip);validated=true;File.WriteAllText(job.Started,"started");if(File.Exists(job.Cancel)){Result(job,"cancelled","更新を中止しました。");return 0;}
   var state=CurrentState()??throw new IOException("起動用の設定を確認してください。");if(Compare(job.Version,state.Version)<=0||!string.Equals(Path.GetFullPath(job.Exe),Path.Combine(VersionDir(state.Version),Exe),StringComparison.OrdinalIgnoreCase))throw new IOException("更新元が一致しません。");
   oldVersion=state.Version;using var parent=Process.GetProcessById(job.Pid);if(!string.Equals(parent.MainModule?.FileName,job.Exe,StringComparison.OrdinalIgnoreCase))throw new IOException("更新元のプロセスが一致しません。");
   NoLinks(job.Zip);if(FileHash(job.Zip)!=job.Sha256)throw new IOException("ZIPの照合に失敗しました。");Extract(job.Zip,job.Version);File.WriteAllText(job.Ready,"ready");
   var wait=Stopwatch.StartNew();while(!parent.WaitForExit(100)){if(File.Exists(job.Cancel)){Result(job,"cancelled","更新を中止しました。");return 0;}if(wait.ElapsedMilliseconds>60000)throw new IOException("アプリが終了しなかったため更新を中止しました。");}
   if(!File.Exists(job.Commit)||File.Exists(job.Cancel)){Result(job,"cancelled","アプリの終了が確認できないため更新を中止しました。");return 0;}
   afterExit=true;WaitRuntimeProcesses(VersionDir(state.Version));if(FileHash(job.Zip)!=job.Sha256)throw new IOException("更新ZIPが変更されました。");Verify(VersionDir(job.Version),Runtime(job.Version));
   var next=new Current{Version=job.Version,Previous=state.Version,Pending=true};Save(next);var ok=LaunchPending(next);Result(job,ok?"success":"error",ok?"更新が完了しました。":"更新版を起動できなかったため旧版へ戻しました。");if(!ok)Start(CurrentState()!.Version,null);return ok?0:1;
  }catch(Exception e){if(job!=null&&validated){try{Result(job,"error",e.Message);}catch{}if(afterExit&&oldVersion!=null&&!RuntimeRunning(VersionDir(job.Version))&&!RuntimeRunning(VersionDir(oldVersion))){try{if(CurrentState()?.Version!=oldVersion)Save(new Current{Version=oldVersion});Start(oldVersion,null);}catch{}}}throw;}
 }
 static void Result(Job job,string status,string message){var result=new{schema=1,status,message,version=job.Version};Atomic(job.Result,result);if(File.Exists(job.Commit)&&!File.Exists(job.Cancel))Atomic(job.LastResult,result);}
 static void WaitRuntimeProcesses(string dir){var watch=Stopwatch.StartNew();while(true){var busy=false;foreach(var p in Process.GetProcesses()){using(p)try{if(p.Id!=Environment.ProcessId&&p.MainModule?.FileName is string exe&&Inside(exe,dir))busy=true;}catch{}}if(!busy)return;if(watch.ElapsedMilliseconds>15000)throw new IOException("本体ファイルが使用中です。アプリを閉じてから再試行してください。");Thread.Sleep(200);}}
 static void Uninstall(){
  if(!Directory.Exists(Versions))return;foreach(var dir in Directory.EnumerateDirectories(Versions)){if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)continue;var name=Path.GetFileName(dir);if(name.StartsWith("app-")&&VersionOk(name[4..])){WaitRuntimeProcesses(dir);CleanVersion(name[4..]);}}
  foreach(var name in new[]{"current.json","current.json.backup"}){var p=Path.Combine(Root,name);if(File.Exists(p)&&OwnedState(p)){NoLinks(p);File.Delete(p);}}RemoveEmpty(Versions);
 }
 sealed class Layout{public int Schema{get;set;}public string Product{get;set;}="";public int Protocol{get;set;}public string SeedVersion{get;set;}="";public string SeedSha256{get;set;}="";}
 sealed class Current{[JsonRequired]public int Schema{get;set;}=1;[JsonRequired]public string Product{get;set;}=Program.Product;public string Version{get;set;}="";public string? Previous{get;set;}public bool Pending{get;set;}public string? Health{get;set;}}
 sealed class Manifest{public int Schema{get;set;}public string Product{get;set;}="";public string Version{get;set;}="";public List<Entry> Files{get;set;}=new();}
 sealed class Entry{public string Path{get;set;}="";public long Size{get;set;}public string Sha256{get;set;}="";}
 sealed class Job{public string Zip{get;set;}="";public string Exe{get;set;}="";public int Pid{get;set;}public string Version{get;set;}="";public string Sha256{get;set;}="";public string Started{get;set;}="";public string Ready{get;set;}="";public string Commit{get;set;}="";public string Cancel{get;set;}="";public string Result{get;set;}="";public string LastResult{get;set;}="";}
}
