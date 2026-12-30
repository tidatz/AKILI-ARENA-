using System;
using UnityEngine;

namespace AkiliArena {
    [Serializable] public class Profile { public string id,name,skin,league; public int coins,xp,lp; }
    [Serializable] public class Athlete { public string id,name,skin; public float progress; public int health,stamina,focus,score,correct,wrong,lane,stepIndex,gateAnswered; public bool finished,forfeit,boost,block,dodge,counter; public RemoteCar car; }
    [Serializable] public class RemoteCar { public float offset,speed,lateralSpeed,nitroSeconds,contactSeconds; public int passed,finishMs,sequence; public bool offRoad; }
    [Serializable] public class RemoteGate { public float distance; public int target; public string[] choices; }
    [Serializable] public class HealthFeatures { public bool arcadeRacing,privateRooms,monthlyRanks; }
    [Serializable] public class ArenaHealth { public HealthFeatures features; }
    [Serializable] public class DriveAction { public string action,roomId,requestId; public int sequence,steering,throttle,brake; public bool boost; }
    [Serializable] public class Gate { public int id; public string target; public string[] choices; public long expires; }
    [Serializable] public class Result { public string id,name; public int rank,reward,correct,score,progress; public bool forfeit,draw,eligible; }
    [Serializable] public class Room { public string id,mode,status,phase,ruleset; public int track,elapsedMs; public RemoteGate[] gates; public int min,max,round,distance; public bool friendly,privateRoom; public string privateInvite; public long privateExpiresAt,startAt,started,endsAt,roundEnds; public Athlete[] players; public Gate challenge; public Result[] results; public string[] pattern; }
    [Serializable] public class QueueNotice { public string roomId,reason; public long at; }
    [Serializable] public class State { public HealthFeatures features; public QueueNotice queueNotice; public Profile user; public string token,role,registrationId; public bool verificationRequired; public string[] inventory; public bool dailyClaimed; public long serverTime,dailyResetAt; public Room room; }
    [Serializable] public class Access { public string email,password,name,invite; }
    [Serializable] public class PrivateJoin { public string code; }
    [Serializable] public class Join { public string mode,eventId,ruleset; public int track; }
    [Serializable] public class LeagueEvent { public string id,title,mode; public long opens,closes; public int friendly; }
    [Serializable] public class Leagues { public LeagueEvent[] events; }
    [Serializable] public class StoreItem { public string item; }
    [Serializable] public class InputAction { public string action,roomId,requestId; }
    [Serializable] public class GateAction { public string action,roomId,requestId; public int value,challengeId; }
    [Serializable] public class StepAction { public string action,value,roomId,requestId; }
    [Serializable] public class VerifyAccount { public string registrationId,code; }
    [Serializable] public class DeleteAccount { public string password,confirmation; }
    [Serializable] public class DeleteResult { public bool deleted,review; }
    [Serializable] public class RecoveryGenerate { public string password; }
    [Serializable] public class RecoveryResult { public string code; public long expires; }
    [Serializable] public class PasswordChange { public string currentPassword,newPassword; }
    [Serializable] public class PasswordResult { public bool ok; public string token; }
    [Serializable] public class InputResult { public bool accepted; public string roomId; public int stepIndex,sequence; }
    [Serializable] public class Failure { public string error; }
    [Serializable] public class Rankings { public Profile[] players; }
    [Serializable] public class MonthlyRank { public string name; public long lp; public int rank; }
    [Serializable] public class MonthlyRanks { public string period,basis; public long starts,ends; public MonthlyRank[] players; }

    public static class ArenaConfig {
        public static string Endpoint {
            get { var asset=Resources.Load<TextAsset>("ArenaEndpoint"); return asset == null ? "" : asset.text.Trim().TrimEnd('/'); }
        }
        public static bool IsAllowed(string url) {
            if(!Uri.TryCreate(url,UriKind.Absolute,out Uri uri)||!string.IsNullOrEmpty(uri.UserInfo)||!string.IsNullOrEmpty(uri.Query)||!string.IsNullOrEmpty(uri.Fragment)||uri.AbsolutePath!="/") return false;
            if(uri.Scheme=="https")return true;
#if UNITY_EDITOR
            return uri.Scheme=="http" && uri.IsLoopback;
#else
            return false;
#endif
        }
    }
}
