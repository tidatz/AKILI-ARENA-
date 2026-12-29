using System;

namespace AkiliArena {
    // Offline-only, deterministic arcade vehicle dynamics. No network, economy or Unity dependency.
    public sealed class ArcadeRaceDrive {
        public const float Distance=840f, HalfRoad=7.2f, LaneWidth=4f;
        public const int GateCount=9;
        public sealed class Racer {
            public float Progress, Offset, Speed, LateralSpeed, NitroSeconds, Focus;
            public int Correct, Wrong, Passed, FinishMs;
            public bool Finished, Boosting, OffRoad;
            public float ContactSeconds;
        }
        public sealed class Checkpoint {
            public float Distance;
            public int Target;
            public readonly string[] Choices=new string[3];
        }
        public readonly Racer[] Cars;
        public readonly Checkpoint[] Gates=new Checkpoint[GateCount];
        readonly int difficulty;
        readonly Random random;
        readonly int[,] botTarget;
        public readonly int Track;
        public int ElapsedMs { get; private set; }
        public bool Done { get; private set; }
        public float Steering, Throttle, Brake;
        bool boostRequested;
        public ArcadeRaceDrive(int difficulty,int seed,int track=0,int racerCount=4) {
            if(difficulty<0||difficulty>3)throw new ArgumentOutOfRangeException(nameof(difficulty));
            if(track<0||track>1)throw new ArgumentOutOfRangeException(nameof(track));
            if(racerCount<4||racerCount>8)throw new ArgumentOutOfRangeException(nameof(racerCount));
            Cars=new Racer[racerCount];botTarget=new int[racerCount,GateCount];
            Track=track;this.difficulty=difficulty;random=new Random(seed);
            var symbols=new[]{"△","○","□","◇","✦"};
            for(int n=0;n<GateCount;n++){
                var checkpoint=new Checkpoint{Distance=75f+n*84f,Target=random.Next(3)};
                var pool=(string[])symbols.Clone();
                for(int i=0;i<3;i++){int j=random.Next(i,pool.Length);string tmp=pool[i];pool[i]=pool[j];pool[j]=tmp;checkpoint.Choices[i]=pool[i];}
                Gates[n]=checkpoint;
                for(int i=1;i<Cars.Length;i++)botTarget[i,n]=random.Next(100)<new[]{52,66,82,94}[difficulty]?checkpoint.Target:(checkpoint.Target+1+random.Next(2))%3;
            }
            for(int i=0;i<Cars.Length;i++)Cars[i]=new Racer{Offset=-4.5f+i*3f};
        }
        public static float Lane(int lane)=>(lane-1)*LaneWidth;
        public static float Center(float z,int track=0)=>(float)(track==0?14*Math.Sin(z*.012)+8*Math.Sin(z*.023):24*Math.Sin(z*.009)-7*Math.Sin(z*.027));
        public static float Slope(float z,int track=0)=>(float)(track==0?.168*Math.Cos(z*.012)+.184*Math.Cos(z*.023):.216*Math.Cos(z*.009)-.189*Math.Cos(z*.027));
        public static float Clamp(float n,float lo,float hi)=>Math.Max(lo,Math.Min(hi,n));
        static float Approach(float a,float b,float amount)=>a<b?Math.Min(a+amount,b):Math.Max(a-amount,b);
        public void ClearControls(){Steering=Throttle=Brake=0;boostRequested=false;}
        public void Boost(){if(!Done)boostRequested=true;}
        public void Step50ms(){
            if(Done)return;
            const float dt=.05f;
            ElapsedMs+=50;
            for(int i=0;i<Cars.Length;i++){
                var car=Cars[i];if(car.Finished)continue;
                car.ContactSeconds=Math.Max(0,car.ContactSeconds-dt);
                float steer=Clamp(Steering,-1,1),throttle=Clamp(Throttle,0,1),brake=Clamp(Brake,0,1);
                bool boost=i==0&&boostRequested;
                float max=i==0?34f:22f+difficulty*2.5f+i*.35f;
                if(i>0){
                    throttle=1;brake=0;boost=car.Focus>=100f;
                    int gate=Math.Min(car.Passed,GateCount-1);
                    float target=Lane(botTarget[i,gate]);
                    steer=Clamp((target-car.Offset)*.75f-car.LateralSpeed*.18f,-1,1);
                }
                if(boost&&car.Focus>=100&&car.NitroSeconds<=0){car.Focus=0;car.NitroSeconds=2.4f;}
                car.Boosting=car.NitroSeconds>0;car.NitroSeconds=Math.Max(0,car.NitroSeconds-dt);
                car.OffRoad=Math.Abs(car.Offset)>HalfRoad-.65f;
                float limit=(max+(car.Boosting?10:0))*(car.OffRoad?.52f:1f);
                float acceleration=throttle*14f-brake*28f-2.6f+(car.Boosting?11f:0);
                car.Speed=Clamp(car.Speed+acceleration*dt,0,50f);
                if(car.Speed>limit)car.Speed=Approach(car.Speed,limit,dt*(car.OffRoad?19f:9f));
                // Steering is responsive at speed and cannot rotate a stationary car.
                float bend=(Slope(car.Progress+4,Track)-Slope(car.Progress-4,Track))/8f;
                float cornerLoad=-bend*car.Speed*car.Speed*.20f;
                float lateralTarget=steer*7.8f*Clamp(car.Speed/9f,0,1)+Clamp(cornerLoad,-2.1f,2.1f);
                car.LateralSpeed=Approach(car.LateralSpeed,lateralTarget,dt*20f);
                float nextOffset=car.Offset+car.LateralSpeed*dt;
                if(Math.Abs(nextOffset)>HalfRoad+1.3f){
                    nextOffset=Clamp(nextOffset,-HalfRoad-1.3f,HalfRoad+1.3f);
                    car.LateralSpeed=0;car.Speed=Math.Max(0,car.Speed-14f*dt);
                }
                car.Offset=nextOffset;
                float old=car.Progress;car.Progress=Math.Min(Distance,old+car.Speed*dt);
                while(car.Passed<GateCount&&car.Progress>=Gates[car.Passed].Distance){
                    var gate=Gates[car.Passed++];
                    if(Math.Abs(car.Offset-Lane(gate.Target))<=1.7f){car.Correct++;car.Focus=Math.Min(100,car.Focus+34);}
                    else{car.Wrong++;car.Speed*=.72f;}
                }
                if(car.Progress>=Distance){car.Finished=true;car.FinishMs=ElapsedMs;car.Speed=0;car.Boosting=false;car.NitroSeconds=0;}
            }
            // Arcade bump response: adjacent cars exchange lateral space, the rear car loses speed.
            for(int a=0;a<Cars.Length;a++)for(int b=a+1;b<Cars.Length;b++){
                Racer first=Cars[a],second=Cars[b];
                if(first.Finished||second.Finished||Math.Abs(first.Progress-second.Progress)>3.25f||Math.Abs(first.Offset-second.Offset)>1.55f)continue;
                Racer rear=first.Progress<second.Progress?first:second;
                Racer front=rear==first?second:first;
                rear.Speed=Math.Min(rear.Speed,Math.Max(0,front.Speed-2f));
                float sign=first.Offset<second.Offset?-1f:1f;
                first.Offset=Clamp(first.Offset+sign*.085f,-HalfRoad-1.3f,HalfRoad+1.3f);
                second.Offset=Clamp(second.Offset-sign*.085f,-HalfRoad-1.3f,HalfRoad+1.3f);
                first.ContactSeconds=second.ContactSeconds=.20f;
            }
            boostRequested=false;
            // A human finishing still sees all standings; idle users cannot hold the practice forever.
            bool all=true;foreach(var car in Cars)if(!car.Finished)all=false;
            Done=all||ElapsedMs>=95000;
        }
    }
}
