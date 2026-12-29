using System;
using System.Collections.Generic;
using UnityEngine;

namespace AkiliArena {
    // Native geometry and animation: art blockout, not final photo-realistic assets.
    public partial class ArenaWorld : MonoBehaviour {
        class Actor { public GameObject root; public Transform[] limbs; public Vector3 target; public int score; public float punchUntil; public bool boost; public Athlete pose; public float speed,cycle; }
        readonly Dictionary<string,Actor> actors=new Dictionary<string,Actor>();
        readonly Dictionary<Color,Material> mats=new Dictionary<Color,Material>();
        readonly Dictionary<string,Mesh> meshes=new Dictionary<string,Mesh>();
        readonly Dictionary<bool,Material> trackMats=new Dictionary<bool,Material>();
        readonly List<Texture2D> surfaceTextures=new List<Texture2D>();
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
        // Closed, smooth parametric bodywork: original mesh, no external vehicle design or artwork.
        Transform Loft(Transform parent,string name,string key,Vector4[] sections,Color color){
            if(!meshes.TryGetValue(key,out var mesh)){
                const int segments=16;var verts=new List<Vector3>();var tris=new List<int>();
                foreach(var row in sections)for(int j=0;j<segments;j++){
                    float a=2*Mathf.PI*j/segments;
                    float x=Mathf.Cos(a)*row.y,y=Mathf.Lerp(row.z,row.w,(Mathf.Sin(a)+1)*.5f);
                    verts.Add(new Vector3(x,y,row.x));
                }
                for(int i=0;i<sections.Length-1;i++)for(int j=0;j<segments;j++){
                    int a=i*segments+j,b=i*segments+(j+1)%segments,c=(i+1)*segments+j,d=(i+1)*segments+(j+1)%segments;
                    tris.AddRange(new[]{a,b,c,b,d,c});
                }
                int back=verts.Count;verts.Add(new Vector3(0,(sections[0].z+sections[0].w)*.5f,sections[0].x));
                var end=sections[sections.Length-1];int front=verts.Count;verts.Add(new Vector3(0,(end.z+end.w)*.5f,end.x));
                for(int j=0;j<segments;j++){int next=(j+1)%segments,offset=(sections.Length-1)*segments;tris.AddRange(new[]{back,next,j,front,offset+j,offset+next});}
                mesh=new Mesh{name=key};mesh.SetVertices(verts);mesh.SetTriangles(tris,0);mesh.RecalculateNormals();mesh.RecalculateBounds();meshes[key]=mesh;
            }
            var body=new GameObject(name,typeof(MeshFilter),typeof(MeshRenderer));body.transform.SetParent(parent,false);
            body.GetComponent<MeshFilter>().sharedMesh=mesh;body.GetComponent<MeshRenderer>().sharedMaterial=Mat(color);return body.transform;
        }
        void NewStage(Room r){
            if(stage!=null){stage.gameObject.SetActive(false);Destroy(stage.gameObject);}actors.Clear();cameraZ=0;mode=r.mode;roomId=r.id;stage=new GameObject("Live "+mode).transform;stage.SetParent(transform,false);
            cam.fieldOfView=63;cam.backgroundColor=new Color32(87,135,159,255);
            if(Manual(r))CoastalStage();else if(mode=="boxing")BoxingStage();else TrackStage(r.mode=="racing",r.distance);
        }
        Material TrackMaterial(bool racing,float width,float length){
            if(trackMats.TryGetValue(racing,out var found))return found;
            var material=new Material(Mat(racing?road:new Color32(151,72,52,255)));material.color=Color.white;
            var texture=new Texture2D(128,128,TextureFormat.RGB24,true);texture.name=racing?"Original asphalt surface":"Original running track surface";texture.wrapMode=TextureWrapMode.Repeat;texture.filterMode=FilterMode.Trilinear;
            var pixels=new Color32[128*128];var rng=new System.Random(racing?221:228);Color32 baseTone=racing?new Color32(65,71,77,255):new Color32(150,73,54,255);
            for(int i=0;i<pixels.Length;i++){int n=rng.Next(-15,16);pixels[i]=new Color32((byte)Mathf.Clamp(baseTone.r+n,0,255),(byte)Mathf.Clamp(baseTone.g+n,0,255),(byte)Mathf.Clamp(baseTone.b+n,0,255),255);}
            texture.SetPixels32(pixels);texture.Apply(true,true);surfaceTextures.Add(texture);material.mainTexture=texture;material.mainTextureScale=new Vector2(width/2,length/2);
            if(material.HasProperty("_Glossiness"))material.SetFloat("_Glossiness",racing ? .16f : .07f);
            trackMats[racing]=material;return material;
        }
        void TrackStage(bool racing,int distance){
            float width=racing?28:19;float length=Mathf.Max(220,distance+55);
            Cube(stage,"Ground",new Vector3(0,-.22f,length/2),new Vector3(145,.4f,length+70),grass);
            var track=Cube(stage,"Track",new Vector3(0,.02f,length/2),new Vector3(width,.12f,length),racing?road:new Color32(151,72,52,255));track.GetComponent<Renderer>().sharedMaterial=TrackMaterial(racing,width,length);
            RenderSettings.fog=true;RenderSettings.fogMode=FogMode.Linear;RenderSettings.fogColor=new Color32(87,135,159,255);RenderSettings.fogStartDistance=90;RenderSettings.fogEndDistance=260;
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
            RenderSettings.fog=false;
            Cube(stage,"Arena floor",new Vector3(0,-.25f,0),new Vector3(30,.5f,30),road);
            Cube(stage,"Ring platform",new Vector3(0,.3f,0),new Vector3(11,.6f,11),new Color32(24,79,101,255));
            for(int i=-1;i<=1;i+=2)for(int j=-1;j<=1;j+=2)Cube(stage,"Ring corner",new Vector3(i*5.2f,1.55f,j*5.2f),new Vector3(.35f,2.5f,.35f),i==j?teal:gold);
            foreach(float y in new[]{1.25f,1.82f,2.39f})for(int s=-1;s<=1;s+=2){Cube(stage,"Rope",new Vector3(0,y,s*5.2f),new Vector3(10.4f,.07f,.07f),white);Cube(stage,"Rope",new Vector3(s*5.2f,y,0),new Vector3(.07f,.07f,10.4f),white);}
            for(int s=-1;s<=1;s+=2)for(int i=0;i<4;i++)Cube(stage,"Tiered seats",new Vector3(s*(8+i*1.4f),.45f+i*.65f,0),new Vector3(1.4f,.9f+i*1.3f,18),new Color32(24,37,53,255));
            cam.transform.position=new Vector3(0,2.95f,-4.0f);cam.transform.LookAt(new Vector3(0,1.52f,0));
        }
        Color Skin(Athlete p,int index){if(p.skin=="gold")return gold;if(p.skin=="ember")return new Color32(221,67,73,255);if(p.skin=="ocean")return new Color32(45,129,231,255);return index%2==0?teal:new Color32(224,122,71,255);}
        bool AddImportedShell(Transform root,Color paint){
            var prefab=Resources.Load<GameObject>("ArenaCarShell");if(prefab==null)return false;
            var shell=Instantiate(prefab,root,false);shell.name="Original sculpted vehicle shell";
            var renderers=shell.GetComponentsInChildren<MeshRenderer>();if(renderers.Length==0){shell.SetActive(false);Destroy(shell);return false;}
            Bounds bounds=renderers[0].bounds;foreach(var r in renderers)bounds.Encapsulate(r.bounds);
            if(bounds.size.z<=0.001f||bounds.size.z<bounds.size.x*1.4f||bounds.size.y>bounds.size.z){shell.SetActive(false);Destroy(shell);return false;}
            foreach(var r in renderers){
                var materials=r.sharedMaterials;for(int i=0;i<materials.Length;i++)if(materials[i]!=null&&materials[i].name.IndexOf("ArenaPaint",StringComparison.OrdinalIgnoreCase)>=0)materials[i]=Mat(paint);r.sharedMaterials=materials;
            }
            var parts=shell.GetComponentsInChildren<Transform>();Transform front=null,back=null;
            foreach(var part in parts){if(part.name.StartsWith("LightStrip",StringComparison.Ordinal))front=part;if(part.name.StartsWith("TailLight",StringComparison.Ordinal))back=part;}
            if(front!=null&&back!=null&&root.InverseTransformPoint(front.position).z<root.InverseTransformPoint(back.position).z)shell.transform.localRotation=Quaternion.Euler(0,180,0)*shell.transform.localRotation;
            float scale=3.72f/bounds.size.z;shell.transform.localScale*=scale;
            return true;
        }
        Actor Car(Athlete p,int i){
            var root=new GameObject(p.name);root.transform.SetParent(stage,false);var c=Skin(p,i);
            var dark=new Color32(18,23,28,255);var metal=new Color32(174,184,190,255);
            if(!AddImportedShell(root.transform,c)){
            Loft(root.transform,"Sculpted sport body","AA_body",new[]{
                new Vector4(-1.86f,.60f,.25f,.68f),new Vector4(-1.64f,.85f,.21f,.88f),new Vector4(-1.08f,.91f,.19f,.88f),
                new Vector4(-.30f,.83f,.18f,.83f),new Vector4(.54f,.84f,.18f,.78f),new Vector4(1.20f,.86f,.20f,.67f),
                new Vector4(1.66f,.73f,.24f,.52f),new Vector4(1.82f,.51f,.29f,.45f)},c);
            Loft(root.transform,"Panoramic cockpit","AA_glass",new[]{
                new Vector4(-1.25f,.57f,.68f,.78f),new Vector4(-.81f,.63f,.73f,1.16f),new Vector4(-.40f,.61f,.75f,1.27f),
                new Vector4(.12f,.59f,.74f,1.23f),new Vector4(.77f,.61f,.64f,.78f)},new Color32(21,42,58,255));
            Loft(root.transform,"Roof spine","AA_roof",new[]{new Vector4(-.80f,.38f,1.09f,1.16f),new Vector4(-.38f,.43f,1.19f,1.29f),new Vector4(.10f,.40f,1.17f,1.25f),new Vector4(.30f,.30f,1.05f,1.12f)},c);
            Cube(root.transform,"Front splitter",new Vector3(0,.23f,1.52f),new Vector3(1.50f,.08f,.47f),dark);
            Cube(root.transform,"Rear diffuser",new Vector3(0,.23f,-1.64f),new Vector3(1.54f,.11f,.32f),dark);
            Cube(root.transform,"Rear wing",new Vector3(0,.98f,-1.60f),new Vector3(1.54f,.075f,.42f),dark);
            foreach(int n in new[]{-1,1}){
                Cube(root.transform,"Wing mount",new Vector3(n*.52f,.78f,-1.60f),new Vector3(.10f,.37f,.15f),dark);
                var mirror=Primitive(root.transform,PrimitiveType.Sphere,"Mirror",new Vector3(n*.81f,.86f,.34f),new Vector3(.22f,.12f,.23f),c);
                var lamp=Primitive(root.transform,PrimitiveType.Sphere,"LED headlight",new Vector3(n*.53f,.49f,1.61f),new Vector3(.43f,.11f,.23f),white);lamp.localRotation=Quaternion.Euler(0,n*-14,0);
                Cube(root.transform,"Tail LED",new Vector3(n*.54f,.56f,-1.70f),new Vector3(.46f,.09f,.13f),new Color32(255,54,48,255));
                Cube(root.transform,"Side sill",new Vector3(n*.80f,.22f,0),new Vector3(.10f,.13f,1.36f),dark);
            }
            }
            var wheels=new List<Transform>();
            for(int side=-1;side<=1;side+=2)for(int end=-1;end<=1;end+=2){
                var pivot=new GameObject("Wheel assembly").transform;pivot.SetParent(root.transform,false);pivot.localPosition=new Vector3(side*.83f,.34f,end*1.08f);
                var tire=Primitive(pivot,PrimitiveType.Cylinder,"Rubber tire",Vector3.zero,new Vector3(.70f,.18f,.70f),dark);tire.localRotation=Quaternion.Euler(0,0,90);
                var hub=Primitive(pivot,PrimitiveType.Cylinder,"Alloy hub",new Vector3(side*.185f,0,0),new Vector3(.44f,.035f,.44f),metal);hub.localRotation=Quaternion.Euler(0,0,90);
                for(int spoke=0;spoke<5;spoke++){float angle=spoke*72;var detail=Cube(pivot,"Alloy spoke",new Vector3(side*.222f,Mathf.Sin(angle*Mathf.Deg2Rad)*.12f,Mathf.Cos(angle*Mathf.Deg2Rad)*.12f),new Vector3(.03f,.035f,.24f),dark);detail.localRotation=Quaternion.Euler(-angle,0,0);}
                wheels.Add(pivot);
            }
            return new Actor{root=root,limbs=wheels.ToArray()};
        }
        Transform Joint(Transform p,string name,Vector3 at){var t=new GameObject(name).transform;t.SetParent(p,false);t.localPosition=at;return t;}
        public void Apply(Room r,string me){
            if(r?.players==null)return;if(roomId!=r.id)NewStage(r);state=r;selfId=me;
            var active=new HashSet<string>();foreach(var p in r.players)active.Add(p.id);
            var stale=new List<string>();foreach(var id in actors.Keys)if(!active.Contains(id))stale.Add(id);
            foreach(var id in stale){actors[id].root.SetActive(false);Destroy(actors[id].root);actors.Remove(id);}
            for(int i=0;i<r.players.Length;i++){
                var p=r.players[i];
                bool fresh=!actors.TryGetValue(p.id,out var a);
                if(fresh){a=mode=="racing"?Car(p,i):Human(p,i,mode=="boxing");actors[p.id]=a;}
                a.pose=p;a.root.SetActive(!p.forfeit);a.boost=p.boost;
                if(mode=="boxing"){
                    bool solo=r.id.StartsWith("practice-",StringComparison.Ordinal);
                    a.target=new Vector3(solo?p.ringX:i==0?-.42f:.42f,.63f,p.dodge ? .18f : 0);
                    a.root.transform.rotation=Quaternion.Euler(0,i==0?90:-90,0);
                    if(!solo&&p.score>a.score)a.punchUntil=Time.time+.37f;
                    a.score=solo?p.strike:p.score;
                }else{
                    float width=mode=="racing"?28:19;
                    float x=-width/2+(i+.5f)*width/8;
                    if(Manual(r))x=CoastDrive.X(p.progress)+p.offset;
                    else if(mode=="racing")x+=Mathf.Clamp(p.lane-1,-1,1)*.30f;
                    a.target=new Vector3(x,.12f,p.progress);
                    if(p.id==me)cameraZ=p.progress;
                }
                if(fresh)a.root.transform.position=a.target;
            }
        }
        void Update(){
            if(state==null)return;
            float dt=Time.deltaTime;
            foreach(var a in actors.Values){
                var tr=a.root.transform;
                Vector3 prev=tr.position;
                tr.position=Vector3.Lerp(prev,a.target,1-Mathf.Exp(-dt*(Manual(state)?20:9)));
                float distance=(tr.position-prev).magnitude;
                a.speed=Mathf.Lerp(a.speed,distance/Mathf.Max(dt,.001f),1-Mathf.Exp(-13*dt));
                if(mode=="racing"){
                    var p=a.pose;
                    if(Manual(state))tr.rotation=Quaternion.Euler(-p.bodyPitch*Mathf.Rad2Deg,(p.heading+p.slideAngle)*Mathf.Rad2Deg,2.1f*p.bodyLean);
                    a.cycle=(a.cycle+distance/.35f*Mathf.Rad2Deg)%360;
                    foreach(var w in a.limbs)w.localRotation=Quaternion.Euler(0,w.localPosition.z>0?p.steering*21:0,0)*Quaternion.Euler(a.cycle,0,0);
                }else Pose(a,dt,distance);
            }
            if(!actors.TryGetValue(selfId??"",out var self))return;
            var player=self.root.transform.position;
            if(Manual(state)){
                var p=self.pose;
                float yaw=Mathf.LerpAngle(CoastDrive.Direction(p.progress+.45f*p.velocity)*Mathf.Rad2Deg,p.heading*Mathf.Rad2Deg,.52f);
                var direction=Quaternion.Euler(0,yaw,0)*Vector3.forward;
                cam.transform.position=player-direction*(6.3f+.025f*p.velocity)+Vector3.up*(2.24f+.013f*p.velocity);
                cam.transform.rotation=Quaternion.Euler(6.4f,yaw,0);
                cam.fieldOfView=Mathf.Lerp(cam.fieldOfView,58+p.velocity*.15f+(p.boost?4:0),1-Mathf.Exp(-5*dt));
            }else if(mode=="boxing"&&state.players.Length==2){
                float x=(state.players[0].ringX+state.players[1].ringX)*.5f;
                cam.transform.position=Vector3.Lerp(cam.transform.position,new Vector3(x,2.45f,-3.35f),1-Mathf.Exp(-4*dt));
                cam.transform.LookAt(new Vector3(x,1.48f,0));
            }else if(mode!="boxing"){
                float x=player.x;
                var desired=mode=="sprint"?new Vector3(x+2.4f,2.3f,player.z-5.2f):new Vector3(x*.28f,8.7f,cameraZ-15);
                cam.transform.position=Vector3.Lerp(cam.transform.position,desired,1-Mathf.Exp(-dt*7));
                cam.transform.LookAt(new Vector3(mode=="sprint"?x:x*.20f,1.3f,cameraZ+(mode=="sprint"?2:13)));
            }
        }
        void OnDestroy(){foreach(var m in mats.Values)Destroy(m);foreach(var mesh in meshes.Values)Destroy(mesh);foreach(var material in trackMats.Values)Destroy(material);foreach(var texture in surfaceTextures)Destroy(texture);}
    }
}
