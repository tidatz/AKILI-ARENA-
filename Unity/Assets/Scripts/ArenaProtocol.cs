using System;
using UnityEngine;

namespace AkiliArena {
    [Serializable] public class Profile { public string id,name,skin,league; public int coins,xp,lp; }
    [Serializable] public class Athlete {
        [NonSerialized] public float offset,heading,velocity,steering,slideAngle,bodyLean,bodyPitch,ringX,windup;
        [NonSerialized] public int checkpoint,strike;
         public string id,name,skin; public float progress; public int health,stamina,focus,score,correct,wrong,lane,stepIndex,gateAnswered; public bool finished,forfeit,boost,block,dodge,counter; }
    [Serializable] public class Gate { public int id; public string target; public string[] choices; public long expires; }
    [Serializable] public class Result { public string id,name; public int rank,reward,correct,score,progress; public bool forfeit,draw,eligible; }
    [Serializable] public class Room { public string id,mode,status,phase; public int min,max,round,distance; public bool friendly; public long startAt,started,endsAt,roundEnds; public Athlete[] players; public Gate challenge; public Result[] results; public string[] pattern; }
    [Serializable] public class State { public Profile user; public string token,role,registrationId; public bool verificationRequired; public string[] inventory; public bool dailyClaimed; public long serverTime; public Room room;
        // Inline Unity serialization may materialize an absent reference as an empty object.
        // Only a server-issued room identifier can enter the multiplayer routing flow.
        public bool HasPlayerSession(){
            return (string.IsNullOrEmpty(role)||role=="player") &&
                !string.IsNullOrWhiteSpace(token) && !string.IsNullOrWhiteSpace(user?.id);
        }
        public void NormalizeRoom(){
            if(string.IsNullOrWhiteSpace(room?.id))room=null;
        }
    }
    [Serializable] public class Access { public string email,password,name; }
    [Serializable] public class Join { public string mode,eventId; }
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
    [Serializable] public class InputResult { public bool accepted; public string roomId; public int stepIndex; }
    [Serializable] public class Failure { public string error; }
    [Serializable] public class Rankings { public Profile[] players; }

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
