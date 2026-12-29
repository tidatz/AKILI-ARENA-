using System;
using System.Linq;

namespace AkiliArena {
    public enum SportCue { None, Impact, Landed, Block, Step, Miss, Boost, Round }
    // Snapshot transitions rather than button taps: duplicate/stale polls cannot replay effects.
    public sealed class SportFeedback {
        string roomId,playerId,phase;
        long time;
        int health,opponentHealth,score,correct,wrong,round;
        bool boost,counter;
        public void Reset(){roomId=null;}
        public SportCue Observe(Room room,Athlete self,long now){
            if(room==null||self==null||room.status!="active"||(room.mode!="boxing"&&room.mode!="sprint")){Reset();return SportCue.None;}
            var other=room.players?.FirstOrDefault(p=>p.id!=self.id);
            int otherHP=other?.health??100;
            bool first=room.id!=roomId||self.id!=playerId;
            if(!first&&now<time)return SportCue.None;
            SportCue cue=SportCue.None;
            if(!first){
                if(room.mode=="boxing"){
                    if(self.health<health)cue=SportCue.Impact;
                    else if(otherHP<opponentHealth)cue=SportCue.Landed;
                    else if(self.counter&&!counter&&self.score>score)cue=SportCue.Block;
                    else if(room.round!=round||room.phase!=phase)cue=SportCue.Round;
                }else{
                    if(self.boost&&!boost)cue=SportCue.Boost;
                    else if(self.wrong>wrong)cue=SportCue.Miss;
                    else if(self.correct>correct)cue=SportCue.Step;
                }
            }
            roomId=room.id;playerId=self.id;time=now;health=self.health;opponentHealth=otherHP;
            score=self.score;correct=self.correct;wrong=self.wrong;round=room.round;phase=room.phase;
            counter=self.counter;boost=self.boost;return cue;
        }
        // Original, short non-musical noise transients. No sampled or melodic material.
        public static float[] Samples(SportCue cue,int rate=24000){
            if(cue==SportCue.None||rate<8000||rate>48000)return Array.Empty<float>();
            double duration=cue==SportCue.Boost?.32:cue==SportCue.Round?.20:.13;
            int n=(int)(rate*duration);var data=new float[n];var rng=new Random(1201+(int)cue*91);
            double low=0,prior=0;
            for(int i=0;i<n;i++){
                double t=i/(double)rate,x=i/(double)(n-1),noise=rng.NextDouble()*2-1;
                low=.82*low+.18*noise;double high=noise-prior;prior=noise;
                double envelop=Math.Min(1,t/.004)*Math.Pow(1-x,2);
                double v=cue==SportCue.Impact?.65*low+.15*noise:
                    cue==SportCue.Landed?.5*low+.27*noise:
                    cue==SportCue.Block?.4*high+.2*low:
                    cue==SportCue.Step?.5*low+.08*high:
                    cue==SportCue.Miss?.34*high:
                    cue==SportCue.Boost?.32*noise*(.4+.6*x):.28*high;
                data[i]=(float)Math.Max(-.7,Math.Min(.7,v*envelop));
            }
            return data;
        }
    }
}
