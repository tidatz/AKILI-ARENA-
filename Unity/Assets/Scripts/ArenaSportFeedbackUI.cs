using System.Collections.Generic;
using UnityEngine;

namespace AkiliArena {
    public partial class ArenaClient {
        readonly SportFeedback sportFeedback=new SportFeedback();
        readonly Dictionary<SportCue,AudioClip> sportClips=new Dictionary<SportCue,AudioClip>();
        AudioSource sportAudio;
        bool hapticsEnabled;
        float lastHaptic=-100f,lastSportCue=-100f;
        void StopSportEffects(){if(sportAudio!=null)sportAudio.Stop();}
        void UpdateSportFeedback(Room r,Athlete self){
            var cue=sportFeedback.Observe(r,self,state.serverTime);
            if(cue==SportCue.None||Time.unscaledTime-lastSportCue<.09f)return;
            lastSportCue=Time.unscaledTime;
            if(effectsEnabled){
                if(sportAudio==null){
                    sportAudio=gameObject.AddComponent<AudioSource>();sportAudio.playOnAwake=false; sportAudio.spatialBlend=0f;
                }
                if(!sportClips.TryGetValue(cue,out AudioClip clip)){
                    var samples=SportFeedback.Samples(cue);
                    clip=AudioClip.Create("Arena "+cue,samples.Length,1,24000,false);clip.SetData(samples,0);sportClips.Add(cue,clip);
                }
                sportAudio.PlayOneShot(clip,.65f);
            }
            if(hapticsEnabled&&(cue==SportCue.Impact||cue==SportCue.Miss||cue==SportCue.Boost)&&Time.unscaledTime-lastHaptic>=1.2f){
                lastHaptic=Time.unscaledTime;
#if UNITY_ANDROID && !UNITY_EDITOR
                Handheld.Vibrate();
#endif
            }
        }
        string SportGuide(Room r,Athlete self){
            if(r.mode=="boxing"){
                if(r.phase=="rest")return Local("Pumzika • nguvu inarudi","Rest • stamina regenerating");
                if(self.counter)return Local("Jaribu COUNTER sasa","Try COUNTER now");
                if(self.focus>=100)return Local("Tumia FOCUS kuongeza nguvu","Use FOCUS to recover stamina");
                if(self.correct==0)return Local("Hatua 1: PUNCH ikipatikana","Step 1: Land a PUNCH");
                if(self.stamina<15)return Local("Pumzika kidogo, kisha BLOCK","Rest briefly, then BLOCK");
                return Local("Hatua 2: BLOCK au DODGE kabla ya ngumi","Step 2: BLOCK or DODGE before a punch");
            }
            if(self.finished)return Local("Umemaliza mbio!","You finished!");
            if(self.focus>=100)return Local("BOOST iko tayari","BOOST is ready");
            if(self.stamina<15)return Local("Pumzika kidogo ili nguvu irudi","Rest briefly to regain stamina");
            if(self.correct<4)return Local("Hatua 1: Linganisha alama • ","Step 1: Match symbols • ")+self.correct+"/4";
            return Local("Hatua 2: Jaza focus • ","Step 2: Fill focus • ")+self.focus+"%";
        }
        void OnDestroy(){StopSportEffects();foreach(var clip in sportClips.Values)if(clip!=null)Destroy(clip);}
    }
}
