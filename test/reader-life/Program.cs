static LifeSample[] Samples(params bool[] dead)=>dead.Select((d,i)=>new LifeSample(i,d)).ToArray();
static void Check(PublicLifeTracker t,int id,string expected){if(t.State(id)!=expected)throw new Exception($"Player {id}: expected {expected}, got {t.State(id)}");}
var tracker=new PublicLifeTracker();
tracker.Update(GamePhase.Tasks,Samples(false,false,false),null);
tracker.Update(GamePhase.Tasks,Samples(true,false,false),null);Check(tracker,0,"alive");
tracker.Update(GamePhase.Meeting,Samples(true,false,false),null);Check(tracker,0,"dead");
tracker.Update(GamePhase.Meeting,Samples(true,true,false),null);Check(tracker,1,"alive");
tracker.Update(GamePhase.Meeting,Samples(true,true,false),2);
tracker.Update(GamePhase.Exile,Samples(true,true,false),null);Check(tracker,1,"dead");Check(tracker,2,"alive");
tracker.Update(GamePhase.Exile,Samples(true,true,true),null);Check(tracker,2,"exiled");
tracker.Update(GamePhase.Ended,Samples(true,true,true),null);Check(tracker,2,"exiled");
tracker.Update(GamePhase.Lobby,Samples(true,true,true),null);Check(tracker,0,"alive");Check(tracker,2,"alive");
tracker.Update(GamePhase.Tasks,Samples(false,false,false),null);
tracker.Update(GamePhase.Meeting,Samples(false,false,false),1);
tracker.Update(GamePhase.Meeting,Samples(false,false,false),-1);
tracker.Update(GamePhase.Tasks,Samples(false,false,false),null);
tracker.Update(GamePhase.Tasks,Samples(false,true,false),null);Check(tracker,1,"alive");
tracker.Update(GamePhase.Meeting,Samples(false,true,false),null);Check(tracker,1,"dead");
tracker.Update(GamePhase.Meeting,Samples(false,true,false),1);
tracker.Update(GamePhase.Exile,Samples(false,true,false),null);Check(tracker,1,"dead");
tracker.Reset();tracker.Update(GamePhase.Meeting,Samples(false,false),0,0);
tracker.Update(GamePhase.Exile,Samples(false,false),null,0);tracker.Update(GamePhase.Tasks,Samples(false,false),null,100);
tracker.Update(GamePhase.Tasks,Samples(true,false),null,5100);Check(tracker,0,"alive");
tracker.Update(GamePhase.Meeting,Samples(true,false),null);Check(tracker,0,"dead");
tracker.Reset();tracker.Update(GamePhase.Meeting,Samples(false,false),null);
tracker.Update(GamePhase.Unknown,Samples(true,false),null);Check(tracker,0,"alive");
tracker.Update(GamePhase.Tasks,Samples(true,false),null);Check(tracker,0,"dead");
tracker.Update(GamePhase.Lobby,Samples(false,false),null);tracker.Update(GamePhase.Tasks,Samples(false,false),null);Check(tracker,0,"alive");
tracker.Reset();tracker.Update(GamePhase.Meeting,Samples(false,false),null);tracker.Update(GamePhase.Exile,Samples(true,false),0);Check(tracker,0,"exiled");
Console.WriteLine("Life timing checks passed: deaths held during tasks/meeting, meeting edges, late exile confirmation, skipped vote, protected/surviving candidate, stale candidate, unknown phase, end screen and new-round reset.");
tracker.Reset();tracker.Update(GamePhase.Meeting,Samples(false,false),null,0);
tracker.Update(GamePhase.Exile,Samples(false,false),null,0);
tracker.Update(GamePhase.Exile,Samples(true,false),null,600);Check(tracker,0,"dead");
tracker.Update(GamePhase.Tasks,Samples(true,true),null,1200);Check(tracker,1,"dead");
tracker.Reset();tracker.Update(GamePhase.Meeting,Samples(false,false,false),1,0);
tracker.Update(GamePhase.Exile,Samples(false,false,false),null,600);
tracker.Update(GamePhase.Tasks,Samples(false,false,false),null,1200);
tracker.Update(GamePhase.Tasks,Samples(true,true,false),null,1800);Check(tracker,1,"exiled");Check(tracker,0,"alive");
Console.WriteLine("Regression checks passed: unreadable vote target, late exile phase deaths, return-to-tasks refresh, delayed voted death and hidden task kills.");

// Nebula may remove MeetingHud before delayed exile/extra victims are applied.
tracker.Reset();tracker.Update(GamePhase.Tasks,Samples(false,false,false),null,0,0);
tracker.Update(GamePhase.Meeting,Samples(false,false,false),null,100,0);
tracker.Update(GamePhase.Tasks,Samples(false,false,false),null,200,0);
tracker.Update(GamePhase.Tasks,Samples(true,true,false),null,12000,1);Check(tracker,0,"dead");Check(tracker,1,"dead");
tracker.Update(GamePhase.Tasks,Samples(true,true,true),null,13000,1);Check(tracker,2,"alive");
tracker.Reset();tracker.Update(GamePhase.Tasks,Samples(true,false),null,0,3);Check(tracker,0,"alive");
tracker.Update(GamePhase.Unknown,Samples(true,true),null,100,4);Check(tracker,1,"dead");
tracker.Update(GamePhase.Lobby,Samples(false,false),null,200,0);Check(tracker,0,"alive");
tracker.Update(GamePhase.Tasks,Samples(false,false),null,300,0);
tracker.Update(GamePhase.Tasks,Samples(true,false),null,400,1);Check(tracker,0,"dead");
Console.WriteLine("Nebula completion checks passed: late/multiple exiles without native target, unchanged event hides task kills, initial baseline, unknown native phase and new-game reset.");

// Madmate itself is still exiled immediately. Only its collateral waits.
tracker.Reset();tracker.Update(GamePhase.Tasks,Samples(false,false,false),null,0,0);
tracker.Update(GamePhase.Meeting,Samples(false,false,false),0,100,0);
tracker.Update(GamePhase.Exile,Samples(true,true,true),0,200,0,new HashSet<int>{1});
Check(tracker,0,"exiled");Check(tracker,1,"alive");Check(tracker,2,"dead");
tracker.Update(GamePhase.Tasks,Samples(true,true,true),null,1000,1);Check(tracker,1,"alive");
tracker.Update(GamePhase.Unknown,Samples(true,true,true),null,1100,2);Check(tracker,1,"alive");
tracker.Update(GamePhase.Tasks,Samples(true,true,true),null,3000,2);Check(tracker,1,"alive");
tracker.Update(GamePhase.Meeting,Samples(true,true,true),null,4000,2,new HashSet<int>{1});Check(tracker,1,"dead");
tracker.Update(GamePhase.Tasks,Samples(true,true,true),null,5000,3,new HashSet<int>{1});Check(tracker,1,"dead");
tracker.Update(GamePhase.Lobby,Samples(false,false,false),null,6000,0);Check(tracker,1,"alive");
tracker.Update(GamePhase.Tasks,Samples(false,false,false),null,7000,0);Check(tracker,1,"alive");
tracker.Reset();tracker.Update(GamePhase.Meeting,Samples(false,false),0,0,0);
tracker.Update(GamePhase.Exile,Samples(true,true),0,100,0,new HashSet<int>{1});
tracker.Update(GamePhase.Lobby,Samples(true,true),null,200,0);Check(tracker,1,"alive");
tracker.Update(GamePhase.Tasks,Samples(false,false),null,300,0);Check(tracker,1,"alive");
tracker.Update(GamePhase.Meeting,Samples(false,true),null,400,0);Check(tracker,1,"dead");
Console.WriteLine("Madmate timing passed: source exile and other deaths unchanged, collateral withheld through exile/completion/tasks/unknown, next meeting releases once, lobby/new round/reset clear pending state.");

static SnrObservation F(int count,bool ready,int airship=0,params (int id,int status)[] states)=>new(count,ready,airship,states.ToDictionary(s=>s.id,s=>s.status));
var snr=new SnrMeetingTracker();tracker.Reset();
snr.Update(GamePhase.Tasks,F(-1,true),0);snr.Update(GamePhase.Meeting,F(0,true),100);
tracker.Update(GamePhase.Meeting,Samples(false,false,false,false),0,100,snr.Completed);
snr.Update(GamePhase.Exile,F(0,false,0,(0,5),(1,4),(2,23),(3,26)),200);
tracker.Update(GamePhase.Exile,Samples(true,true,true,true),0,200,snr.Completed,new HashSet<int>{1,2,3});
Check(tracker,0,"exiled");Check(tracker,1,"alive");Check(tracker,2,"alive");Check(tracker,3,"alive");
snr.Update(GamePhase.Tasks,F(0,true,0,(0,5),(1,4),(2,23),(3,26)),800);
if(snr.Completed!=1)throw new Exception("SNR completion not observed");
tracker.Update(GamePhase.Tasks,Samples(true,true,true,true),null,800,snr.Completed,confirmedExiles:snr.ConfirmedExiles(800));snr.Published(tracker);
Check(tracker,1,"alive");Check(tracker,2,"alive");Check(tracker,3,"alive");
snr.Update(GamePhase.Meeting,F(1,true,0,(0,5),(1,4),(2,23),(3,26)),1000);
tracker.Update(GamePhase.Meeting,Samples(true,true,true,true),null,1000,snr.Completed,new HashSet<int>{1,2,3});
Check(tracker,1,"dead");Check(tracker,2,"dead");Check(tracker,3,"dead");
// Native vote target absent + delayed raw flag: retain SNR's confirmed exile.
snr.Reset();tracker.Reset();snr.Update(GamePhase.Tasks,F(-1,true),0);snr.Update(GamePhase.Meeting,F(0,true),100);tracker.Update(GamePhase.Meeting,Samples(false,false),null,100,0);
snr.Update(GamePhase.Tasks,F(0,true,0,(0,5),(1,1)),200);
tracker.Update(GamePhase.Tasks,Samples(false,false),null,200,snr.Completed,confirmedExiles:snr.ConfirmedExiles(200));
snr.Update(GamePhase.Tasks,F(0,true,0,(0,5),(1,1)),300);
tracker.Update(GamePhase.Tasks,Samples(true,false),null,300,snr.Completed,confirmedExiles:snr.ConfirmedExiles(300));snr.Published(tracker);Check(tracker,0,"exiled");
tracker.Update(GamePhase.Tasks,Samples(true,true),null,400,snr.Completed);Check(tracker,1,"alive");
// Airship wrap marker missed between polls, skip vote and initial attachment.
snr.Reset();snr.Update(GamePhase.Tasks,F(2,true,4,(0,5)),0);if(snr.Completed!=0)throw new Exception("Initial history republished");
snr.Update(GamePhase.Meeting,F(3,true,4,(0,5)),100);snr.Update(GamePhase.Tasks,F(3,true,5,(0,5)),200);if(snr.Completed!=1)throw new Exception("Airship completion missed");
snr.Reset();snr.Update(GamePhase.Meeting,F(0,true),0);snr.Update(GamePhase.Tasks,F(0,false),100);snr.Update(GamePhase.Tasks,F(0,true),700);if(snr.Completed!=1)throw new Exception("Skip completion missed");
snr.Update(GamePhase.Tasks,F(0,true),800);if(snr.Completed!=1)throw new Exception("Duplicate completion");
snr.Update(GamePhase.Lobby,F(-1,true),900);if(snr.Completed!=0||snr.ConfirmedExiles(900).Count!=0)throw new Exception("SNR reset failed");
Console.WriteLine("SNR shared timing passed: revenge/lovers/vampire deferred to next meeting, normal exile + missing native target + delayed raw flag, no task kill leak, durable Airship marker, skipped vote, initial baseline and round reset.");

snr.Reset();snr.Update(GamePhase.Tasks,F(0,true),0);snr.Update(GamePhase.Meeting,F(0,true),100);snr.Update(GamePhase.Tasks,F(0,false),200);snr.Update(GamePhase.Tasks,F(0,true),800);if(snr.Completed!=1)throw new Exception("SNR native meeting edge not tracked");

// Compare the same public timeline through each mod's completion mechanism.
foreach(var status in new[]{4,23,26}){
 var nebulaLife=new PublicLifeTracker();var snrLife=new PublicLifeTracker();var meetings=new SnrMeetingTracker();
 void Step(GamePhase phase,LifeSample[] samples,int? voted,int nativeCount,bool ready,int nebulaCount,long time,HashSet<int>? deferred=null){
  meetings.Update(phase,F(nativeCount,ready,0,(0,5),(1,status),(2,2)),time);
  nebulaLife.Update(phase,samples,voted,time,nebulaCount,deferred);
  snrLife.Update(phase,samples,voted,time,meetings.Completed,deferred,meetings.ConfirmedExiles(time));
  meetings.Published(snrLife);
  foreach(var id in new[]{0,1,2})if(nebulaLife.State(id)!=snrLife.State(id))throw new Exception($"Mod parity: {status}/{phase}/{id}");
 }
 Step(GamePhase.Lobby,Samples(false,false,false),null,-1,true,0,0);
 Step(GamePhase.Tasks,Samples(false,false,false),null,-1,true,0,100);
 Step(GamePhase.Meeting,Samples(false,false,false),0,0,true,0,200);
 Step(GamePhase.Exile,Samples(true,true,false),0,0,false,0,300,new HashSet<int>{1});
 Check(nebulaLife,0,"exiled");Check(nebulaLife,1,"alive");
 Step(GamePhase.Tasks,Samples(true,true,false),null,0,true,1,400,new HashSet<int>{1});
 Step(GamePhase.Tasks,Samples(true,true,true),null,0,true,1,500,new HashSet<int>{1});
 Check(nebulaLife,1,"alive");Check(nebulaLife,2,"alive");
 Step(GamePhase.Meeting,Samples(true,true,true),null,1,true,1,600);
 Check(nebulaLife,1,"dead");Check(nebulaLife,2,"dead");
 Step(GamePhase.Lobby,Samples(true,true,true),null,-1,true,0,700);
 Check(nebulaLife,0,"alive");Check(nebulaLife,1,"alive");
 Step(GamePhase.Tasks,Samples(false,false,false),null,-1,true,0,800);
}
Console.WriteLine("Mod parity passed: three SNR collateral kinds match Nebula at exile, completion, hidden task kill, next meeting, lobby and new round.");
