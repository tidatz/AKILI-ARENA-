using System;
using System.Collections.Generic;
using UnityEngine;

namespace AkiliArena {
    // Native geometry and animation: art blockout, not final photo-realistic assets.
    public class ArenaWorld : MonoBehaviour {
        class Actor { public GameObject root; public Transform[] limbs; public Vector3 target; public int score; public float punchUntil; public bool boost; }
        readonly Dictionary<string,Actor> actors=new Dictionary<string,Actor>();
        readonly Dictionary<Color,Material> mats=new Dictionary<Color,Material>();
        Camera cam; Light sun; Transform stage; string mode="",roomId="",selfId; Room state; float cameraZ;
        readonly Color road=new Color32(40,49,58,255), grass=new Color32(39,91,79,255), teal=new Color32(37,221,192,255), gold=new Color32(235,177,60,255), white=new Color32(236,241,247,255);
        public void SetVisible(bool show){gameObject.SetActive(show);}
        void Awake(){
            var cg=new GameObject("Arena camera");cg.transform.SetParent(transform,false);cam=cg.AddComponent<Camera>();cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=new Color32(87,135,159,255);cam.fieldOfView=63;cam.farClipPlane=500;
            var lg=new GameObject("Arena lighting");lg.transform.SetParent(transform,false);sun=lg.AddComponent<Light>();sun.type=LightType.Directional;sun.intensity=1.35f;sun.shadows=LightShadows.Soft;lg.transform.rotation=Quaternion.Euler(43,-28,0);RenderSettings.ambientLight=new Color(.54f,.58f,.65f);
        }
        Material Mat(Color c){if(mats.TryGetValue(c,out var m))return m;var baseMat=Resources.Load<Material>("ArenaMaterial");var shader=Shader.Find("Standard")??Shader.Find("Diffuse");m=baseMat!=null?new Material(baseMat):new Material(shader);m.color=c;if(m.HasProperty("_Glossiness"))m.SetFloat("_Glossiness",.45f);mats[c]=m;return m;}
        Transform Primitive(Transform parent,PrimitiveType type,string name,Vector3 position,Vector3 scale,Color color){
            var g=GameObject.CreatePrimitive(type);g.name=name;g.transform.SetParent(parent,false);g.transform.localPosition=position;g.transform.localScale=scale;
            g.GetComponent<Renderer>().sharedMaterial=Mat(color);var col=g.GetComponent<Collider>();if(col!=null)Destroy(col);return g.transform;
        }
        Transform Cube(Transform p,string n,Vector3 pos,Vector3 sz,Color c)=>Primitive(p,PrimitiveType.Cube,n,pos,sz,c);
        void NewStage(Room r){
            if(stage!=null){stage.gameObject.SetActive(false);Destroy(stage.gameObject);}actors.Clear();cameraZ=0;mode=r.mode;roomId=r.id;stage=new GameObject("Live "+mode).transform;stage.SetParent(transform,false);
            if(mode=="boxing")BoxingStage();else TrackStage(r.mode=="racing",r.distance);
        }
        void TrackStage(bool racing,int distance){
            float width=racing?28:19;float length=Mathf.Max(220,distance+55);
            Cube(stage,"Ground",new Vector3(0,-.22f,length/2),new Vector3(145,.4f,length+70),grass);
            Cube(stage,"Track",new Vector3(0,.02f,length/2),new Vector3(width,.12f,length),racing?road:new Color32(151,72,52,255));
            int lanes=8;for(int i=0;i<=lanes;i++){float x=-width/2+i*width/lanes;Cube(stage,"Lane marking",new Vector3(x,.10f,length/2),new Vector3(.10f,.02f,length),white);}
            for(int i=0;i<lanes;i++)Cube(stage,"Finish stripe",new Vector3(-width/2+(i+.5f)*width/lanes,.11f,distance),new Vector3(width/lanes,.03f,1.5f),i%2==0?white:road);
            for(int side=-1;side<=1;side+=2){
                for(int i=0;i<12;i++){float z=i*32+9;Cube(stage,"Safety barrier",new Vector3(side*(width/2+1.3f),.5f,z),new Vector3(.6f,1,31.8f),new Color32(189,202,212,255));
                    float x=side*(width/2+13);
                    for(int step=0;step<3;step++)Cube(stage,"Grandstand",new Vector3(x+side*step*2,.5f+step*.65f,z),new Vector3(2.0f,1+step*1.3f,22),step%2==0?new Color32(38,58,74,255):teal);
                }
                for(int i=0;i<5;i++){float z=i*70;Cube(stage,"Floodlight pole",new Vector3(side*(width/2+6),6,z),new Vector3(.26f,12,.26f),road);Cube(stage,"Floodlight",new Vector3(side*(width/2+6),12,z),new Vector3(2.3f,.7f,.55f),white);}
            }
            Cube(stage,"Finish gantry",new Vector3(0,7.2f,distance),new Vector3(width+4,1.2f,1.1f),teal);
            foreach(int side in new[]{-1,1})Cube(stage,"Gantry support",new Vector3(side*(width/2+1.4f),3.5f,distance),new Vector3(.7f,7,.7f),road);
        }
        void BoxingStage(){
            Cube(stage,"Arena floor",new Vector3(0,-.25f,0),new Vector3(30,.5f,30),road);
            Cube(stage,"Ring platform",new Vector3(0,.3f,0),new Vector3(11,.6f,11),new Color32(24,79,101,255));
            for(int i=-1;i<=1;i+=2)for(int j=-1;j<=1;j+=2)Cube(stage,"Ring corner",new Vector3(i*5.2f,1.55f,j*5.2f),new Vector3(.35f,2.5f,.35f),i==j?teal:gold);
            foreach(float y in new[]{1.25f,1.82f,2.39f})for(int s=-1;s<=1;s+=2){Cube(stage,"Rope",new Vector3(0,y,s*5.2f),new Vector3(10.4f,.07f,.07f),white);Cube(stage,"Rope",new Vector3(s*5.2f,y,0),new Vector3(.07f,.07f,10.4f),white);}
            for(int s=-1;s<=1;s+=2)for(int i=0;i<4;i++)Cube(stage,"Tiered seats",new Vector3(s*(8+i*1.4f),.45f+i*.65f,0),new Vector3(1.4f,.9f+i*1.3f,18),new Color32(24,37,53,255));
            cam.transform.position=new Vector3(0,7.2f,-11.5f);cam.transform.LookAt(new Vector3(0,1.3f,0));
        }
        Color Skin(Athlete p,int index){if(p.skin=="gold")return gold;if(p.skin=="ember")return new Color32(221,67,73,255);if(p.skin=="ocean")return new Color32(45,129,231,255);return index%2==0?teal:new Color32(224,122,71,255);}
        Actor Car(Athlete p,int i){
            var root=new GameObject(p.name);root.transform.SetParent(stage,false);var c=Skin(p,i);
            Cube(root.transform,"Chassis",new Vector3(0,.49f,0),new Vector3(1.65f,.45f,3.2f),c);
            Cube(root.transform,"Hood",new Vector3(0,.72f,.9f),new Vector3(1.52f,.26f,1.2f),c);
            Cube(root.transform,"Cabin",new Vector3(0,.93f,-.18f),new Vector3(1.25f,.58f,1.45f),new Color32(24,55,74,255));
            Cube(root.transform,"Roof",new Vector3(0,1.25f,-.20f),new Vector3(1.05f,.10f,1.15f),c);
            Cube(root.transform,"Rear spoiler",new Vector3(0,.97f,-1.40f),new Vector3(1.62f,.14f,.35f),road);
            var wheels=new List<Transform>();
            for(int side=-1;side<=1;side+=2)for(int end=-1;end<=1;end+=2){
                var wheel=Primitive(root.transform,PrimitiveType.Cylinder,"Wheel",new Vector3(side*.83f,.34f,end*1.02f),new Vector3(.72f,.14f,.72f),new Color32(16,19,24,255));wheel.rotation=Quaternion.Euler(0,0,90);wheels.Add(wheel);
                Cube(root.transform,"Light",new Vector3(side*.48f,.68f,end*1.61f),new Vector3(.45f,.15f,.07f),end==1?white:new Color32(255,72,48,255));
            }
            return new Actor{root=root,limbs=wheels.ToArray()};
        }
        Transform Limb(Transform p,string name,Vector3 at,Vector3 size,Color c){var pivot=new GameObject(name).transform;pivot.SetParent(p,false);pivot.localPosition=at;Primitive(pivot,PrimitiveType.Capsule,name+" geometry",new Vector3(0,-size.y*.55f,0),size,c);return pivot;}
        Actor Human(Athlete p,int i,bool boxer){
            var root=new GameObject(p.name);root.transform.SetParent(stage,false);var c=Skin(p,i);var skin=new Color32(133,85,57,255);
            Primitive(root.transform,PrimitiveType.Capsule,"Torso",new Vector3(0,1.35f,0),new Vector3(.63f,.62f,.43f),c);
            Primitive(root.transform,PrimitiveType.Sphere,"Head",new Vector3(0,2.06f,0),new Vector3(.41f,.46f,.40f),skin);
            Cube(root.transform,"Waistband",new Vector3(0,.96f,0),new Vector3(.58f,.10f,.44f),white);
            var l= Limb(root.transform,"Left leg",new Vector3(-.20f,.92f,0),new Vector3(.26f,.52f,.25f),road);
            var r= Limb(root.transform,"Right leg",new Vector3(.20f,.92f,0),new Vector3(.26f,.52f,.25f),road);
            var la=Limb(root.transform,"Left arm",new Vector3(-.38f,1.55f,0),new Vector3(.23f,.45f,.24f),skin);
            var ra=Limb(root.transform,"Right arm",new Vector3(.38f,1.55f,0),new Vector3(.23f,.45f,.24f),skin);
            if(boxer){Primitive(la,PrimitiveType.Sphere,"Glove",new Vector3(0,-.55f,0),new Vector3(.32f,.35f,.32f),c);Primitive(ra,PrimitiveType.Sphere,"Glove",new Vector3(0,-.55f,0),new Vector3(.32f,.35f,.32f),c);}
            return new Actor{root=root,limbs=new[]{l,r,la,ra}};
        }
        public void Apply(Room r,string me){
            if(r?.players==null)return;if(roomId!=r.id)NewStage(r);state=r;selfId=me;
            for(int i=0;i<r.players.Length;i++){
                var p=r.players[i];if(!actors.TryGetValue(p.id,out var a)){a=mode=="racing"?Car(p,i):Human(p,i,mode=="boxing");actors[p.id]=a;a.root.transform.position=mode=="boxing"?new Vector3(i==0?-1.6f:1.6f,.63f,0):Vector3.zero;}
                a.root.SetActive(!p.forfeit);a.boost=p.boost;
                if(mode=="boxing"){a.target=new Vector3(i==0?-1.6f:1.6f,.63f,p.dodge ? .38f : 0);a.root.transform.rotation=Quaternion.Euler(0,i==0?90:-90,0);if(p.score>a.score)a.punchUntil=Time.time+.32f;a.score=p.score;}
                else{float width=mode=="racing"?28:19;float x=-width/2+(i+.5f)*width/8;if(mode=="racing")x+=Mathf.Clamp(p.lane-1,-1,1)*.30f;a.target=new Vector3(x,.12f,p.progress);if(p.id==me)cameraZ=p.progress;}
            }
        }
        void Update(){
            if(state==null)return;float dt=Time.deltaTime;
            foreach(var a in actors.Values){
                a.root.transform.position=Vector3.Lerp(a.root.transform.position,a.target,Mathf.Clamp01(dt*7));
                if(mode=="racing"){foreach(var w in a.limbs)w.Rotate(Vector3.up,dt*(a.boost?750:430),Space.Self);}
                else if(mode=="sprint"){float z=Mathf.Sin(Time.time*10+(a.boost?2:0))*45;a.limbs[0].localRotation=Quaternion.Euler(z,0,0);a.limbs[1].localRotation=Quaternion.Euler(-z,0,0);a.limbs[2].localRotation=Quaternion.Euler(-z,0,0);a.limbs[3].localRotation=Quaternion.Euler(z,0,0);}
                else{float punch=Time.time<a.punchUntil?-92:-45;a.limbs[2].localRotation=Quaternion.Euler(-43,0,-12);a.limbs[3].localRotation=Quaternion.Euler(punch,0,12);}
            }
            if(mode!="boxing"){
                float x=actors.TryGetValue(selfId??"",out var self)?self.root.transform.position.x:0;
                var desired=new Vector3(x*.28f,mode=="racing"?8.7f:7.3f,cameraZ-15);
                cam.transform.position=Vector3.Lerp(cam.transform.position,desired,Mathf.Clamp01(dt*5));cam.transform.LookAt(new Vector3(x*.20f,1.5f,cameraZ+13));
            }
        }
        void OnDestroy(){foreach(var m in mats.Values)Destroy(m);}
    }
}
