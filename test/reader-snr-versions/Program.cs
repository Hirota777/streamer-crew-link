using System.Text.Json;
if(args.Length!=2)throw new ArgumentException("mode and DLL required");
if(args[0]=="invalid"){
 try{SnrPalette.Read(args[1]);}catch(Exception e)when(e is IOException or BadImageFormatException or System.Text.DecoderFallbackException){Console.WriteLine("Rejected malformed or unrelated assembly");return;}
 throw new Exception("Invalid resource was accepted");
}
var palette=SnrPalette.Read(args[1]);
if(args[0]=="valid"){
 if(palette.Count!=2||palette[18].Body!="#C8C9CA"||palette[19].Shadow!="#040506")throw new Exception("Colour format/order regression");
}else if(args[0]!="real"||palette.Count<1)throw new Exception("Expected a nonempty palette");
Console.WriteLine(JsonSerializer.Serialize(new{additionalColours=palette.Count,minId=palette.Keys.Min(),maxId=palette.Keys.Max()}));
sealed class NebulaPalette { public record Shade(string Body,string Shadow,string Visor); }
