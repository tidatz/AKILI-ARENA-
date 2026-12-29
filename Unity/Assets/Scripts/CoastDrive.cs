using System;
using UnityEngine;

namespace AkiliArena {
    // Offline simulation. Never reports local transforms or scores to a ranked match.
    public sealed class CoastDrive {
        public const int Length=1300;
        public static readonly int[] Gates={170,350,530,720,895,1080,1230};
        public static float X(float z)=>22*Mathf.Sin(z/69)+11*Mathf.Cos(z/39)+37*Mathf.Sin(z/151);
        public static float Slope(float z)=>22f/69*Mathf.Cos(z/69)-11f/39*Mathf.Sin(z/39)+37f/151*Mathf.Cos(z/151);
        public static float Direction(float z)=>Mathf.Atan(Slope(z));
        public struct Controls {public float gas,brake,steer;}
        public Controls player;
        public readonly int[] targets=new int[Gates.Length];
        readonly int difficulty;
        readonly Athlete[] cars;
        public CoastDrive(Athlete[] drivers,System.Random rng,int level){
            cars=drivers;difficulty=level;
            for(int i=0;i<targets.Length;i++)targets[i]=rng.Next(-1,2);
            for(int i=0;i<cars.Length;i++){
                var p=cars[i];p.offset=i%2==0?-2.3f:2.3f;p.progress=i*5;p.heading=Direction(p.progress);
            }
        }
        public Controls Pilot(int index){
            var p=cars[index];
            float lead=12+p.velocity*.65f,z=p.progress+lead;
            float lane=p.checkpoint<Gates.Length&&Gates[p.checkpoint]-p.progress<75?targets[p.checkpoint]*4.8f:Mathf.Clamp(index-2,-1,1)*3;
            float desired=Mathf.Atan((X(z)+lane-X(p.progress)-p.offset)/lead);
            float steer=Mathf.Clamp((desired-p.heading)*4.4f,-1,1);
            float speed=18+difficulty*2+index*1.55f-Mathf.Abs(steer)*3;
            return new Controls{steer=steer,gas=p.velocity<speed?1:0,brake=p.velocity>speed+2?.4f:0};
        }
        public void Advance(int index,Controls input,float dt){
            var p=cars[index];if(p.finished)return;
            float b=Mathf.Clamp01(input.brake),gas=b>0?0:Mathf.Clamp01(input.gas);
            p.steering=Mathf.Lerp(p.steering,Mathf.Clamp(input.steer,-1,1),1-Mathf.Exp(-12*dt));
            bool off=Mathf.Abs(p.offset)>6.7f;
            float v=p.velocity,initialSpeed=v;
            float drive=gas*(8.8f-.091f*v+(p.boost?6.4f:0));
            v=Mathf.Clamp(v+dt*(drive-.46f-.0036f*v*v-(off?6:0)-15*b),0,52);
            float grip=off?5:11,cap=grip/Mathf.Max(1,v);
            float yaw=Mathf.Clamp(v*Mathf.Tan(.36f*p.steering/(1+.045f*v))/2.48f,-cap,cap);
            float lateral=yaw*v/grip;
            bool sliding=index==0&&!off&&b>.8f&&Mathf.Abs(p.steering)>.38f&&v>13;
            float target=sliding ? .29f*lateral*Mathf.Clamp01((v-13)/9) : 0;
            float recovery=p.slideAngle*p.steering<-.02f||off||v<8 ? 12 : 4;
            p.slideAngle=Mathf.Lerp(p.slideAngle,target,1-Mathf.Exp(-(sliding?10:recovery)*dt));
            p.bodyLean=Mathf.Lerp(p.bodyLean,lateral,1-Mathf.Exp(-9*dt));
            p.bodyPitch=Mathf.Lerp(p.bodyPitch,Mathf.Clamp((v-initialSpeed)/Mathf.Max(dt,.0001f),-16,10)*.0016f,1-Mathf.Exp(-8*dt));
            yaw+=.52f*p.slideAngle;
            float z=p.progress,heading=Direction(z);
            p.heading=Mathf.Clamp(heading+Mathf.Clamp(p.heading+yaw*dt-heading,-1.18f,1.18f),-1.36f,1.36f);
            p.progress=Mathf.Min(Length,z+v*Mathf.Cos(p.heading)*dt);
            p.offset+=v*Mathf.Sin(p.heading)*dt-(X(p.progress)-X(z));
            if(Mathf.Abs(p.offset)>8.45f){
                float side=Mathf.Sign(p.offset);
                p.offset=side*8.4f;p.heading=Direction(p.progress)-.14f*side;p.slideAngle=0;v*=.68f;
            }
            p.velocity=v;
            if(p.checkpoint<Gates.Length&&p.progress>=Gates[p.checkpoint]){
                if(Mathf.Abs(p.offset-targets[p.checkpoint]*4.8f)<2.36f){
                    p.correct++;p.focus=Math.Min(100,p.focus+50);
                }else p.wrong++;
                p.checkpoint++;
            }
        }
        public void Contacts(){
            for(int i=0;i<cars.Length;i++)for(int j=0;j<i;j++){
                var a=cars[i];var b=cars[j];
                if(a.finished||b.finished||Mathf.Abs(a.progress-b.progress)>3.6f)continue;
                float dx=X(a.progress)+a.offset-X(b.progress)-b.offset;
                if(Mathf.Abs(dx)>=1.91f)continue;
                float shift=(1.92f-Mathf.Abs(dx))*.5f*Mathf.Sign(dx);
                a.offset+=shift;b.offset-=shift;
                var back=a.progress>b.progress?b:a;var front=back==a?b:a;
                if(back.velocity>front.velocity)back.velocity=front.velocity*.93f;
            }
        }
    }
}
