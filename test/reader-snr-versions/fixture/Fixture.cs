using System.Runtime.CompilerServices;
public static class Fixture {
 [ModuleInitializer]public static void MustNeverRun(){var path=Environment.GetEnvironmentVariable("SCL_TEST_MOD_MARKER");if(path!=null)File.WriteAllText(path,"executed");}
}
