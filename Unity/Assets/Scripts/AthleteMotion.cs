using System.Collections.Generic;
using UnityEngine;
namespace AkiliArena {
    public partial class ArenaWorld {
        // Cross sections are ordered from sole to crown. Depth and sagittal offset are
        // independent, so calves, chin, upper back, and instep have different profiles.
        static Vector4 R(float y,float w,float d,float z=0)=>new Vector4(y,w,d,z);
        Transform Form(Transform root,string key,Color c,params Vector4[] rings){
            return Surface(root,key,c,()=>{
                const int steps=20;
                var v=new List<Vector3>();var t=new List<int>();
                foreach(var row in rings)for(int k=0;k<steps;k++){
                    float phi=k*2*Mathf.PI/steps;
                    v.Add(new Vector3(row.y*Mathf.Cos(phi),row.x,row.w+row.z*Mathf.Sin(phi)));
                }
                for(int i=0;i<rings.Length-1;i++)for(int k=0;k<steps;k++){
                    int a=i*steps+k,b=i*steps+(k+1)%steps;
                    t.AddRange(new[]{a,a+steps,b,b,a+steps,b+steps});
                }
                int end=v.Count-steps;
                for(int k=1;k<steps-1;k++)t.AddRange(new[]{0,k,k+1,end,end+k+1,end+k});
                return Geometry(v,t);
            });
        }
        Actor Human(Athlete p,int i,bool boxer){
            var root=new GameObject(p.name);root.transform.SetParent(stage,false);
            Color kit=Skin(p,i),dark=new Color32(27,27,37,255);
            Color skin=new[]{new Color32(120,73,48,255),new Color32(173,107,73,255),new Color32(89,55,43,255),new Color32(206,143,99,255)}[i%4];
            var pelvis=Joint(root.transform,"Pelvis",new Vector3(0,.94f,0));
            var spine=Joint(pelvis,"Spine",Vector3.zero);
            Form(spine,"Competition top",boxer?skin:kit,R(-.04f,.145f,.09f),R(.09f,.14f,.102f),R(.19f,.13f,.096f),R(.26f,.145f,.105f),R(.36f,.177f,.124f,.008f),R(.448f,.214f,.138f,.014f),R(.52f,.216f,.113f),R(.564f,.178f,.09f),R(.602f,.08f,.068f));
            Form(pelvis,"Shorts",kit,R(-.12f,.167f,.11f),R(-.065f,.185f,.135f,-.017f),R(.054f,.158f,.113f),R(.092f,.143f,.108f));
            Form(pelvis,"Belt",white,R(.05f,.16f,.116f),R(.094f,.15f,.111f));
            Form(spine,"Neck",skin,R(.54f,.079f,.068f),R(.62f,.059f,.06f,.018f),R(.69f,.069f,.075f,.03f));
            var head=Joint(spine,"Head",new Vector3(0,.635f,.029f));
            Form(head,"Face",skin,R(0,.038f,.045f,.055f),R(.024f,.07f,.077f,.027f),R(.071f,.084f,.093f,.012f),R(.116f,.091f,.107f,.001f),R(.15f,.088f,.103f),R(.19f,.085f,.093f),R(.233f,.048f,.061f),R(.243f,.015f,.021f));
            Form(head,"Hair",dark,R(.141f,.093f,.094f,-.014f),R(.175f,.096f,.113f,-.004f),R(.22f,.081f,.091f),R(.25f,.044f,.057f),R(.259f,.008f,.011f));
            Form(head,"Bridge",skin,R(.063f,.018f,.012f,.105f),R(.079f,.016f,.019f,.112f),R(.121f,.009f,.01f,.102f));
            var bones=new Transform[11];
            bones[8]=pelvis;bones[9]=spine;bones[10]=head;
            for(int n=0;n<2;n++){
                int s=n*2-1;
                Form(head,"Brow",dark,R(0,.021f,.006f),R(.008f,.025f,.006f)).localPosition=new Vector3(.036f*s,.118f,.098f);
                Form(head,"Eye",dark,R(-.004f,.012f,.006f),R(.004f,.014f,.006f)).localPosition=new Vector3(.035f*s,.102f,.1f);
                var leg=bones[n]=Joint(pelvis,"Hip",new Vector3(.094f*s,0,0));
                Form(leg,"Thigh",skin,R(-.46f,.056f,.056f,.008f),R(-.4f,.063f,.066f),R(-.30f,.082f,.092f,.006f),R(-.19f,.092f,.106f),R(-.09f,.093f,.11f),R(0,.075f,.081f));
                Form(leg,"Hem",kit,R(-.2f,.104f,.117f),R(-.155f,.101f,.12f),R(-.025f,.097f,.114f));
                var knee=bones[n+4]=Joint(leg,"Knee",new Vector3(0,-.434f,0));
                Form(knee,"Shin",skin,R(-.437f,.038f,.04f),R(-.37f,.035f,.041f),R(-.26f,.048f,.056f,-.014f),R(-.15f,.066f,.078f,-.021f),R(-.09f,.068f,.07f,-.008f),R(-.014f,.057f,.064f,.006f),R(.035f,.051f,.049f));
                Form(knee,"Cleat",dark,R(-.503f,.056f,.134f,.073f),R(-.482f,.062f,.145f,.077f),R(-.455f,.057f,.128f,.07f),R(-.406f,.051f,.069f,.007f),R(-.38f,.046f,.05f));
                Form(knee,"Grip",white,R(-.51f,.055f,.13f,.072f),R(-.492f,.061f,.144f,.077f));
                var arm=bones[2+n]=Joint(spine,"Shoulder",new Vector3(.213f*s,.498f,0));
                Form(arm,"Deltoid",skin,R(-.325f,.047f,.047f),R(-.24f,.052f,.062f),R(-.168f,.062f,.074f,.008f),R(-.103f,.059f,.069f),R(-.041f,.077f,.087f),R(.034f,.071f,.067f),R(.064f,.034f,.046f));
                var elbow=bones[6+n]=Joint(arm,"Elbow",new Vector3(0,-.303f,0));
                Form(elbow,"Forearm",skin,R(-.276f,.033f,.035f),R(-.195f,.041f,.041f),R(-.105f,.052f,.06f),R(-.047f,.057f,.06f),R(.024f,.045f,.041f));
                if(boxer){
                    Form(elbow,"Wrap",white,R(-.29f,.062f,.065f),R(-.21f,.057f,.058f));
                    Form(elbow,"Glove",kit,R(-.435f,.052f,.046f,.026f),R(-.405f,.091f,.079f,.016f),R(-.355f,.095f,.096f,.013f),R(-.298f,.081f,.08f),R(-.264f,.059f,.058f));
                }else Form(elbow,"Hand",skin,R(-.41f,.013f,.034f),R(-.31f,.027f,.051f),R(-.253f,.035f,.033f));
            }
            return new Actor{root=root,limbs=bones};
        }
        void Pose(Actor a,float dt,float travelled){
            var b=a.limbs;
            a.cycle+=travelled*1.65f;
            var p=a.pose;
            if(mode=="sprint"){
                float run=Mathf.Clamp01(a.speed/3.4f);
                b[9].localRotation=Quaternion.Euler(13*run,0,0);
                b[10].localRotation=Quaternion.Euler(-9*run,0,0);
                float floor=0;
                for(int k=0;k<2;k++){
                    float phase=a.cycle+k*Mathf.PI;
                    float thigh=run*(-19-44*Mathf.Cos(phase));
                    float knee=7+run*(18+94*Mathf.Pow(Mathf.Max(0,-Mathf.Sin(phase)),2));
                    b[k].localRotation=Quaternion.Euler(thigh,0,0);
                    b[k+4].localRotation=Quaternion.Euler(knee,0,0);
                    b[k+2].localRotation=Quaternion.Euler(run*(12+52*Mathf.Cos(phase)),0,(k==0?-1:1)*7);
                    b[k+6].localRotation=Quaternion.Euler(-20-run*(65-15*Mathf.Sin(phase)),0,0);
                    floor=Mathf.Max(floor,.434f*Mathf.Cos(thigh*Mathf.Deg2Rad)+.505f*Mathf.Cos((thigh+knee)*Mathf.Deg2Rad));
                }
                b[8].localPosition=Vector3.up*Mathf.Max(floor,.84f+.06f*run);
                return;
            }
            float wind=p.windup>0?p.windup:Mathf.Clamp01((a.punchUntil-Time.time)/.37f);
            float hit=Mathf.Sin(wind*Mathf.PI);
            int arm=a.score%2;
            b[8].localPosition=Vector3.up*(.873f+.011f*Mathf.Sin(Time.time*6)-.068f*(p.dodge?1:0));
            b[9].localRotation=Quaternion.Euler(9+hit*7,(arm==0?1:-1)*hit*24,p.dodge?23:0);
            b[10].localRotation=Quaternion.Euler(-4,0,0);
            for(int k=0;k<2;k++){
                float amount=arm==k?hit:0;
                float shift=Mathf.Sin(a.cycle*6)*Mathf.Min(1,a.speed)*10;
                b[k].localRotation=Quaternion.Euler(k==0?-33+shift:1-shift,0,k==0?-7:7);
                b[k+4].localRotation=Quaternion.Euler(k==0?34:29,0,0);
                b[k+2].localRotation=Quaternion.Euler(Mathf.Lerp(p.block?-48:-30,-88,amount),0,(k==0?1:-1)*9);
                b[k+6].localRotation=Quaternion.Euler(Mathf.Lerp(-127,-4,amount),0,0);
            }
        }
    }
}
