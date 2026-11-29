var folder=AppContext.BaseDirectory;
var log=Environment.GetEnvironmentVariable("SCL_FIXTURE_LOG");
if(!string.IsNullOrEmpty(log))File.AppendAllText(log,Environment.ProcessId+" "+folder+Environment.NewLine);
var fail=Environment.GetEnvironmentVariable("SCL_FIXTURE_FAIL_VERSION");
if(!string.IsNullOrEmpty(fail)&&folder.Contains("app-"+fail))return 17;
if(Environment.GetEnvironmentVariable("SCL_FIXTURE_MODE")=="hold"){Thread.Sleep(120000);return 0;}
if(Environment.GetEnvironmentVariable("SCL_FIXTURE_MODE")=="delayed-health")Thread.Sleep(1500);
var health=Environment.GetEnvironmentVariable("STREAMER_CREW_LINK_HEALTH_FILE");
if(!string.IsNullOrEmpty(health))File.WriteAllText(health,"ready");
if(Environment.GetEnvironmentVariable("SCL_FIXTURE_MODE")=="delayed-health"){Thread.Sleep(120000);return 0;}
Thread.Sleep(750);return 0;
