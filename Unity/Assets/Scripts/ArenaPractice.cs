using System;
using System.Linq;
using UnityEngine;

namespace AkiliArena {
    // Local simulation only. No token, profile persistence, live room or economy APIs.
    public sealed class PracticeSession {
        public readonly State view;
        public readonly int level;
        readonly Room room;
        readonly System.Random rng;
        readonly float[] energy=new float[4];
        readonly int[] next=new int[4], guard=new int[4], evade=new int[4],
            counter=new int[4], turbo=new int[4], brake=new int[4], stride=new int[4], finish=new int[4];
        readonly int[] reaction={1450,1020,750,540}, cadence={830,600,420,290};
        readonly int[] accuracy={40,63,80,95};
        int now,ready,gateId;
        float carry;
        public PracticeSession(string mode,int difficulty,bool english,int seed){
            if(difficulty<0||difficulty>3||!(mode=="boxing"||mode=="racing"||mode=="sprint"))throw new ArgumentException();
            level=difficulty;rng=new System.Random(seed);
            int count=mode=="boxing"?2:4;
            room=new Room{id="practice-"+Guid.NewGuid().ToString("N"),mode=mode,status="countdown",friendly=true,
                players=new Athlete[count],startAt=3000,round=1,phase="fight",roundEnds=33000,
                distance=mode=="racing"?350:200,pattern=new string[10]};
            for(int i=0;i<room.pattern.Length;i++)room.pattern[i]=rng.Next(2)==0?"L":"R";
            string[] skins={"gold","ocean","ember","default"};
            for(int i=0;i<count;i++){
                room.players[i]=new Athlete{id="local"+i,name=i==0?(english?"YOU":"WEWE"):"BOT "+i,
                    skin=skins[i],lane=1,stamina=100,health=100,gateAnswered=-1};
                energy[i]=100;next[i]=3000+reaction[level]+rng.Next(300);
            }
            view=new State{room=room,user=new Profile{id="local0",name=room.players[0].name}};
        }
        public bool Advance(float seconds){
            carry+=Math.Min(seconds,.25f);
            bool changed=false;
            while(carry>=.05f&&room.status!="done"){
                carry-=.05f;now+=50;view.serverTime=now;changed=true;
                if(now<room.startAt)continue;
                room.status="active";
                if(room.mode=="boxing")FightTick();else TrackTick();
            }
            return changed;
        }
        void NewGate(){
            string[] choices={"△","○","□","◇","✦"};
            for(int i=0;i<3;i++){int j=rng.Next(i,5);string tmp=choices[i];choices[i]=choices[j];choices[j]=tmp;}
            room.challenge=new Gate{id=++gateId,target=choices[rng.Next(3)],choices=choices.Take(3).ToArray(),expires=now+2500};
            for(int i=1;i<4;i++)next[i]=now+reaction[level]+rng.Next(320);
        }
        void TrackTick(){
            bool car=room.mode=="racing";
            if(car&&(room.challenge==null||now>=room.challenge.expires))NewGate();
            for(int i=0;i<4;i++){
                var p=room.players[i];if(p.finished)continue;
                if(i>0&&now>=next[i]){
                    bool correct=rng.Next(100)<accuracy[level];
                    if(p.focus>=100&&turbo[i]<=now){Move(i,"boost");next[i]=now+250;}
                    else if(car){
                        var g=room.challenge;int k=Array.IndexOf(g.choices,g.target);
                        Move(i,"gate",correct?k:(k+1)%3);next[i]=now+250;
                    }else{
                        string side=room.pattern[p.stepIndex%room.pattern.Length];
                        Move(i,correct?side:side=="L"?"R":"L");next[i]=now+cadence[level]+rng.Next(110);
                    }
                }
                p.boost=turbo[i]>now;
                float speed=car?7f:3f;
                if(!car){
                    if(stride[i]>now)speed+=2.8f;
                    AddEnergy(i,stride[i]>now?.08f:.4f);
                    if(p.stamina<15)speed*=.75f;
                }
                if(brake[i]>now)speed*=.55f;
                if(p.boost)speed+=4;
                p.progress=Math.Min(room.distance,p.progress+speed*.05f);
                if(p.progress>=room.distance){p.finished=true;finish[i]=now;}
            }
            if(room.players.All(p=>p.finished)||now>80000)End();
        }
        void AddEnergy(int i,float delta){
            energy[i]=Math.Max(0f,Math.Min(100f,energy[i]+delta));room.players[i].stamina=(int)energy[i];
        }
        void FightTick(){
            if(now>=room.roundEnds){
                if(room.phase=="fight"&&room.round==3){End();return;}
                if(room.phase=="fight"){room.phase="rest";room.roundEnds=now+5000;}
                else {room.phase="fight";room.round++;room.roundEnds=now+30000;next[1]=now+reaction[level];}
            }
            for(int i=0;i<2;i++){
                var p=room.players[i];p.block=guard[i]>now;p.dodge=evade[i]>now;p.counter=counter[i]>now;
                AddEnergy(i,room.phase=="fight"?.18f:.7f);
            }
            if(room.phase!="fight"||now<next[1])return;
            int roll=rng.Next(100);
            string action=room.players[1].stamina<10?"focus":counter[1]>now&&roll<accuracy[level]?"counter":
                roll<45+level*6?"attack":roll<70?"block":roll<87?"dodge":"focus";
            Move(1,action);next[1]=now+reaction[level]+rng.Next(220);
        }
        public void Press(string action,int choice=-1){
            if(room.status!="active"||now<ready||room.players[0].finished)return;
            if(Move(0,action,choice))ready=now+(room.mode=="boxing"?500:180);
        }
        bool Move(int i,string action,int choice=-1){
            var p=room.players[i];
            if(room.mode=="boxing"){
                if(room.phase!="fight")return false;
                int j=1-i;var other=room.players[j];
                if(action=="focus"){AddEnergy(i,10);p.focus=Math.Min(100,p.focus+15);return true;}
                if(action=="block"||action=="dodge"){
                    int cost=action=="block"?3:6;if(p.stamina<cost)return false;
                    AddEnergy(i,-cost);guard[i]=action=="block"?now+950:0;evade[i]=action=="dodge"?now+650:0;return true;
                }
                bool riposte=action=="counter";
                if((riposte&&counter[i]<=now)||(!riposte&&action!="attack")||p.stamina<7)return false;
                AddEnergy(i,-7);guard[i]=evade[i]=0;
                if(!riposte&&(guard[j]>now||evade[j]>now)){
                    guard[j]=evade[j]=0;counter[j]=now+1300;other.score++;return true;
                }
                int damage=riposte?10:p.focus==100?12:7;
                if(!riposte&&p.focus==100)p.focus=0;
                counter[i]=0;p.score+=damage;other.health=Math.Max(0,other.health-damage);
                if(other.health==0)End();return true;
            }
            if(action=="boost"&&p.focus>=100&&now>=turbo[i]){turbo[i]=now+2500;p.focus=0;return true;}
            if(room.mode=="racing"){
                if(action=="brake"){brake[i]=now+650;return true;}
                var g=room.challenge;
                if(action!="gate"||choice<0||choice>2||p.gateAnswered==g.id)return false;
                p.gateAnswered=g.id;p.lane=choice;
                if(g.choices[choice]==g.target){p.correct++;p.progress+=5;p.focus=Math.Min(100,p.focus+25);}
                else p.wrong++;
            }else{
                if((action!="L"&&action!="R")||p.stamina<3)return false;
                AddEnergy(i,-2);
                if(action==room.pattern[p.stepIndex%room.pattern.Length]){
                    p.stepIndex++;p.correct++;p.progress+=.75f;stride[i]=now+900;p.focus=Math.Min(100,p.focus+5);
                }else p.wrong++;
            }
            return true;
        }
        void End(){
            room.status="done";
            bool boxing=room.mode=="boxing";
            Func<int,int> metric=i=>boxing?room.players[i].health*1000+room.players[i].score:
                finish[i]>0?1000000-finish[i]:(int)(room.players[i].progress*100);
            var order=Enumerable.Range(0,room.players.Length).OrderByDescending(metric).ToArray();
            room.results=order.Select(i=>{
                var p=room.players[i];
                return new Result{id=p.id,name=p.name,rank=1+order.Count(j=>metric(j)>metric(i)),
                    correct=p.correct,eligible=true,score=p.score,progress=(int)p.progress};
            }).ToArray();
        }
    }
}
