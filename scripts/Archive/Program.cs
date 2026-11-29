using System.IO.Compression;
if(args.Length!=2)throw new IOException("Source and target required");
var root=Path.TrimEndingDirectorySeparator(Path.GetFullPath(args[0]));var target=Path.GetFullPath(args[1]);
if(target.StartsWith(root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException("Archive must be outside the source");
var files=new List<string>();
void Walk(string dir){if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new IOException("Linked build directory");foreach(var file in Directory.EnumerateFiles(dir)){if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)throw new IOException("Linked build file");files.Add(file);}foreach(var child in Directory.EnumerateDirectories(dir))Walk(child);}
Walk(root);files.Sort(StringComparer.Ordinal);
using var stream=new FileStream(target,FileMode.Create,FileAccess.Write,FileShare.None);using var archive=new ZipArchive(stream,ZipArchiveMode.Create);
foreach(var file in files){var name=Path.GetRelativePath(root,file).Replace('\\','/');var entry=archive.CreateEntry(name,CompressionLevel.Optimal);using var input=File.OpenRead(file);using var output=entry.Open();input.CopyTo(output);}
