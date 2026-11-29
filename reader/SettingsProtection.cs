using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

// Separate pipe-only utility mode; never opens or reads the game process.
static class SettingsProtection {
 [StructLayout(LayoutKind.Sequential)] struct Blob { public int Length; public IntPtr Data; }
 [DllImport("crypt32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool CryptProtectData(ref Blob input,string description,ref Blob entropy,IntPtr reserved,IntPtr prompt,uint flags,out Blob output);
 [DllImport("crypt32.dll",SetLastError=true)] static extern bool CryptUnprotectData(ref Blob input,out IntPtr description,ref Blob entropy,IntPtr reserved,IntPtr prompt,uint flags,out Blob output);
 [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr value);
 public static int Run(bool protect){
  byte[]? bytes=null,result=null;var input=new Blob();var entropy=new Blob();var output=new Blob();IntPtr description=IntPtr.Zero;
  try{
   using var stream=Console.OpenStandardInput();using var memory=new MemoryStream();var buffer=new byte[65536];int count;
   while((count=stream.Read(buffer))>0){if(memory.Length+count>2*1024*1024)return 1;memory.Write(buffer,0,count);}bytes=memory.ToArray();if(bytes.Length==0||(protect&&bytes.Length>1024*1024))return 1;
   var purpose=Encoding.UTF8.GetBytes("Streamer crew link settings export v1");input.Length=bytes.Length;input.Data=Marshal.AllocHGlobal(bytes.Length);Marshal.Copy(bytes,0,input.Data,bytes.Length);entropy.Length=purpose.Length;entropy.Data=Marshal.AllocHGlobal(purpose.Length);Marshal.Copy(purpose,0,entropy.Data,purpose.Length);
   // UI_FORBIDDEN only: never LOCAL_MACHINE. DPAPI binds to the current user.
   var ok=protect?CryptProtectData(ref input,"Streamer crew link settings",ref entropy,IntPtr.Zero,IntPtr.Zero,1,out output):CryptUnprotectData(ref input,out description,ref entropy,IntPtr.Zero,IntPtr.Zero,1,out output);
   if(!ok||output.Length<1||output.Length>2*1024*1024)return 1;result=new byte[output.Length];Marshal.Copy(output.Data,result,0,output.Length);using var target=Console.OpenStandardOutput();target.Write(result);target.Flush();return 0;
  }catch{return 1;}
  finally{if(bytes!=null)CryptographicOperations.ZeroMemory(bytes);if(result!=null)CryptographicOperations.ZeroMemory(result);if(input.Data!=IntPtr.Zero){for(int i=0;i<input.Length;i++)Marshal.WriteByte(input.Data,i,0);Marshal.FreeHGlobal(input.Data);}if(entropy.Data!=IntPtr.Zero)Marshal.FreeHGlobal(entropy.Data);if(output.Data!=IntPtr.Zero){for(int i=0;i<output.Length;i++)Marshal.WriteByte(output.Data,i,0);LocalFree(output.Data);}if(description!=IntPtr.Zero)LocalFree(description);}
 }
}
