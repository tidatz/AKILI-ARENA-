using System;
using System.Collections.Generic;
using System;
using UnityEngine;

namespace AkiliArena {
    // Original stylized dusk circuit. Only the signed-out/offline practice path uses this world.
    public partial class ArenaWorld {
        ArcadeRaceDrive arcadeDrive;
        AudioSource raceEngine,raceFx; AudioClip engineClip,nitroClip; bool wasBoosting;
        bool arcadeWideCamera,arcadeEco;
        public void SetArcadePerformance(bool eco){arcadeEco=eco;if(arcadeDrive!=null&&sun!=null)sun.shadows=eco?LightShadows.None:LightShadows.Soft;}
        public void ToggleArcadeCamera(){arcadeWideCamera=!arcadeWideCamera;}
        readonly List<Mesh> arcadeMeshes=new List<Mesh>();
        readonly Color ink=new Color32(19,30,43,255), darkBlue=new Color32(34,53,76,255),
            ice=new Color32(116,222,255,255), amber=new Color32(255,173,74,255), violet=new Color32(126,105,217,255);
        Vector3 TrackPoint(float offset,float z,float y=0)=>new Vector3(ArcadeRaceDrive.Center(z,arcadeDrive.Track)+offset,y,z);
        float Heading(float z)=>Mathf.Atan(ArcadeRaceDrive.Slope(z,arcadeDrive.Track))*Mathf.Rad2Deg;
        void ReleaseArcadeMeshes(){foreach(var mesh in arcadeMeshes)if(mesh!=null)Destroy(mesh);arcadeMeshes.Clear();}
        void ResetLighting(){
            ReleaseArcadeMeshes();
            StopRaceAudio();
            cam.backgroundColor=new Color32(87,135,159,255);cam.fieldOfView=63;cam.farClipPlane=500;
            sun.color=Color.white;sun.intensity=1.35f;sun.shadows=LightShadows.Soft;sun.transform.rotation=Quaternion.Euler(43,-28,0);
            RenderSettings.ambientLight=new Color(.54f,.58f,.65f);
        }
        Transform Ribbon(string name,float from,float to,float left,float right,float y,Color color,Material material=null){
            // One continuous indexed strip rather than hundreds of separate road cubes.
            int segments=Mathf.CeilToInt((to-from)/2f);
            var verts=new List<Vector3>();var uv=new List<Vector2>();var indices=new List<int>();
            for(int i=0;i<=segments;i++){
                float z=Mathf.Lerp(from,to,(float)i/segments);
                verts.Add(TrackPoint(left,z,y));verts.Add(TrackPoint(right,z,y));
                uv.Add(new Vector2(0,z/8));uv.Add(new Vector2(1,z/8));
                if(i<segments){int a=i*2;indices.AddRange(new[]{a,a+2,a+1,a+1,a+2,a+3});}
            }
            var mesh=new Mesh{name=name};mesh.SetVertices(verts);mesh.SetUVs(0,uv);mesh.SetTriangles(indices,0);mesh.RecalculateNormals();mesh.RecalculateBounds();arcadeMeshes.Add(mesh);
            var go=new GameObject(name,typeof(MeshFilter),typeof(MeshRenderer));go.transform.SetParent(stage,false);
            go.GetComponent<MeshFilter>().sharedMesh=mesh;go.GetComponent<MeshRenderer>().sharedMaterial=material??Mat(color);return go.transform;
        }
        Transform RoadProp(string name,float x,float z,float y,Vector3 size,Color c){
            var prop=Cube(stage,name,TrackPoint(x,z,y),size,c);prop.localRotation=Quaternion.Euler(0,Heading(z),0);return prop;
        }
        void StopRaceAudio(){
            if(raceEngine!=null)raceEngine.Stop();if(raceFx!=null)raceFx.Stop();wasBoosting=false;
        }
        // Original procedural vehicle sound effects, not music; no network or asset purchase.
        AudioClip MakeEngineClip(){
            const int rate=22050;var data=new float[rate];var rng=new System.Random(62);float filtered=0;
            for(int i=0;i<rate;i++){
                float t=(float)i/rate;float phase=2*Mathf.PI*40*t;
                filtered=.85f*filtered+.15f*((float)rng.NextDouble()*2-1);
                float envelope=.76f+.24f*Mathf.Sin(2*Mathf.PI*4*t);
                data[i]=(.30f*Mathf.Sin(phase)+.14f*Mathf.Sin(phase*2)+.055f*Mathf.Sin(phase*3)+.045f*filtered)*envelope;
            }
            // Fade only the small noise discontinuity on the loop seam.
            for(int i=0;i<160;i++){float blend=i/160f;data[data.Length-160+i]=Mathf.Lerp(data[data.Length-160+i],data[0],blend);}
            var clip=AudioClip.Create("Arena engine loop",data.Length,1,rate,false);clip.SetData(data,0);return clip;
        }
        AudioClip MakeNitroClip(){
            const int rate=22050;var data=new float[rate/2];var rng=new System.Random(17);float noise=0;
            for(int i=0;i<data.Length;i++){float t=(float)i/data.Length;noise=.78f*noise+.22f*((float)rng.NextDouble()*2-1);
                data[i]=noise*Mathf.Sin(t*Mathf.PI)*.62f;}
            var clip=AudioClip.Create("Arena nitro whoosh",data.Length,1,rate,false);clip.SetData(data,0);return clip;
        }
        void SetupRaceAudio(){
            if(FindFirstObjectByType<AudioListener>()==null)cam.gameObject.AddComponent<AudioListener>();
            if(engineClip==null)engineClip=MakeEngineClip();if(nitroClip==null)nitroClip=MakeNitroClip();
            if(raceEngine==null){raceEngine=cam.gameObject.AddComponent<AudioSource>();raceEngine.playOnAwake=false;raceEngine.loop=true;raceEngine.spatialBlend=0f;}
            if(raceFx==null){raceFx=cam.gameObject.AddComponent<AudioSource>();raceFx.playOnAwake=false;raceFx.spatialBlend=0f;}
            raceEngine.clip=engineClip;raceEngine.pitch=.62f;raceEngine.volume=.10f;raceEngine.Play();wasBoosting=false;
        }
        void BuildArcadeStage(ArcadeRaceDrive drive){
            SetupRaceAudio();
            sun.shadows=arcadeEco?LightShadows.None:LightShadows.Soft;
            float end=ArcadeRaceDrive.Distance+50;
            bool ridge=drive.Track==1;
            cam.backgroundColor=ridge?new Color32(167,115,93,255):new Color32(43,59,92,255);cam.farClipPlane=490;cam.fieldOfView=58;
            sun.color=ridge?new Color(1f,.77f,.51f):new Color(1f,.82f,.65f);sun.intensity=ridge?1.85f:1.6f;sun.transform.rotation=Quaternion.Euler(30,-62,0);
            RenderSettings.ambientLight=new Color(.55f,.59f,.76f);RenderSettings.fog=true;
            RenderSettings.fogMode=FogMode.Linear;RenderSettings.fogColor=cam.backgroundColor;RenderSettings.fogStartDistance=95;RenderSettings.fogEndDistance=310;
            Cube(stage,"Dusk terrain",new Vector3(0,-.36f,end/2),new Vector3(230,.65f,end+70),ridge?new Color32(115,77,57,255):ink);
            Ribbon("Continuous asphalt",-25,end,-7.2f,7.2f,.09f,road,TrackMaterial(true,14.4f,end+25));
            Ribbon("Left run-off",-25,end,-9.2f,-7.2f,.055f,darkBlue);
            Ribbon("Right run-off",-25,end,7.2f,9.2f,.055f,darkBlue);
            foreach(int side in new[]{-1,1}){
                float edge=side*7.04f;
                Ribbon("Luminous circuit stripe",-25,end,edge-.085f,edge+.085f,.102f,ice);
                float wall=side*9.35f;
                Ribbon("Outer barrier base",-25,end,wall-.35f,wall+.35f,.14f,darkBlue);
                for(int i=0;i<30;i++){
                    float z=12+i*29;
                    RoadProp("Barrier light",side*9.35f,z,.56f,new Vector3(.28f,.27f,1.3f),i%4==0?amber:ice);
                    if(i%2==0){
                        RoadProp("Stadium pole",side*13.8f,z,4.5f,new Vector3(.20f,9,.20f),darkBlue);
                        RoadProp("Stadium light",side*13.8f,z,9,new Vector3(2.4f,.35f,.55f),white);
                    }
                    if(i%3==0){
                        float height=7+(i%5)*2.5f;
                        if(ridge){
                            var rock=Primitive(stage,PrimitiveType.Sphere,"Sandstone ridge",TrackPoint(side*38,z,height*.35f),new Vector3(18,height*1.7f,28),new Color32(139,91,68,255));
                            rock.localRotation=Quaternion.Euler(6,i*14,8);
                        }else{
                            RoadProp("Terraced backdrop",side*(28+(i%3)*5),z,height/2,new Vector3(10,height,21),darkBlue);
                            RoadProp("Rooftop accent",side*(28+(i%3)*5),z,height+.1f,new Vector3(10,.2f,21),i%2==0?violet:ice);
                        }
                    }
                }
            }
            // Reflective dashed lane markers are continuous along the curve.
            for(int i=0;i<60;i++){
                float z=5+i*14;
                foreach(float x in new[]{-2f,2f})RoadProp("Lane dash",x,z,.105f,new Vector3(.10f,.022f,5),white);
            }
            for(int n=0;n<drive.Gates.Length;n++){
                float z=drive.Gates[n].Distance;
                RoadProp("Checkpoint bridge",0,z,4.15f,new Vector3(14f,.58f,1.1f),darkBlue);
                foreach(int side in new[]{-1,1})RoadProp("Checkpoint pillar",side*6.65f,z,2.0f,new Vector3(.45f,4.1f,.72f),ice);
                for(int lane=0;lane<3;lane++){
                    float x=ArcadeRaceDrive.Lane(lane);
                    RoadProp("Checkpoint lane marker",x,z,.12f,new Vector3(3.1f,.05f,.65f),amber);
                    RoadProp("Checkpoint number panel",x,z-.08f,3.75f,new Vector3(2.4f,.68f,.25f),ink);
                    var label=new GameObject("Gate lane "+(lane+1),typeof(TextMesh));label.transform.SetParent(stage,false);
                    label.transform.position=TrackPoint(x,z-.28f,3.75f);label.transform.rotation=Quaternion.Euler(0,Heading(z),0);
                    var text=label.GetComponent<TextMesh>();text.text=(lane+1).ToString();text.fontSize=48;text.characterSize=.12f;text.anchor=TextAnchor.MiddleCenter;text.alignment=TextAlignment.Center;text.color=white;
                }
            }
            float finish=ArcadeRaceDrive.Distance;
            for(int i=0;i<12;i++)RoadProp("Checkered finish",-6.6f+i*1.2f,finish,.12f,new Vector3(1.2f,.04f,1.2f),i%2==0?white:ink);
            RoadProp("Finish bridge",0,finish,5.0f,new Vector3(15,1.0f,1.1f),amber);
            foreach(int side in new[]{-1,1})RoadProp("Finish pillar",side*7,finish,2.5f,new Vector3(.6f,5,.7f),darkBlue);
            var batch=new List<GameObject>();
            foreach(var filter in stage.GetComponentsInChildren<MeshFilter>()){
                if(filter.sharedMesh!=null&&filter.sharedMesh.isReadable&&filter.GetComponent<MeshRenderer>()!=null)batch.Add(filter.gameObject);
            }
            if(batch.Count>0)StaticBatchingUtility.Combine(batch.ToArray(),stage.gameObject);
        }
        void ApplyArcade(Room r,string me,ArcadeRaceDrive drive){
            for(int i=0;i<r.players.Length;i++){
                var player=r.players[i];var car=drive.Cars[i];
                var target=TrackPoint(car.Offset,car.Progress,.12f);
                if(!actors.TryGetValue(player.id,out var actor)){
                    actor=Car(player,i);actors[player.id]=actor;actor.root.transform.position=target;
                    actor.nitro=new GameObject("Nitro wake").transform;actor.nitro.SetParent(actor.root.transform,false);
                    foreach(int side in new[]{-1,1}){
                        var flame=Primitive(actor.nitro,PrimitiveType.Sphere,"Exhaust glow",new Vector3(side*.44f,.38f,-2.2f),new Vector3(.18f,.18f,1.35f),ice);
                    }
                    actor.nitro.gameObject.SetActive(false);
                }
                actor.target=target;actor.boost=car.Boosting;actor.speed=car.Speed;
                actor.yaw=Heading(car.Progress)+Mathf.Clamp(car.LateralSpeed*2.5f,-19,19);
                actor.tilt=Mathf.Clamp(-car.LateralSpeed*1.1f,-6f,6f);
            }
        }
        void UpdateArcade(float dt){
            foreach(var actor in actors.Values){
                actor.root.transform.position=Vector3.Lerp(actor.root.transform.position,actor.target,Mathf.Clamp01(dt*12));
                actor.root.transform.rotation=Quaternion.Slerp(actor.root.transform.rotation,Quaternion.Euler(0,actor.yaw,actor.tilt),Mathf.Clamp01(dt*9));
                foreach(var wheel in actor.limbs)wheel.Rotate(Vector3.right,actor.speed*dt*165,Space.Self);
                if(actor.nitro!=null)actor.nitro.gameObject.SetActive(actor.boost);
            }
            int own=Math.Max(0,Array.FindIndex(state.players,p=>p.id==selfId));var car=arcadeDrive.Cars[own];float z=car.Progress;
            float back=arcadeWideCamera?12.5f:7.8f,height=arcadeWideCamera?5.3f:3.25f;
            Vector3 desired=TrackPoint(car.Offset*.78f,z-back,height);
            if(actors.TryGetValue(selfId??"",out var self)){
                var forward=Quaternion.Euler(0,Heading(z),0)*Vector3.forward;
                desired=self.root.transform.position-forward*back+Vector3.up*height;
            }
            if(Vector3.Distance(cam.transform.position,desired)>35f)cam.transform.position=desired;
            else cam.transform.position=Vector3.Lerp(cam.transform.position,desired,Mathf.Clamp01(dt*7));
            cam.transform.LookAt(TrackPoint(car.Offset*.35f,z+14,1.3f));
            cam.fieldOfView=Mathf.Lerp(cam.fieldOfView,58+car.Speed*.20f+(car.Boosting?7:0),Mathf.Clamp01(dt*4));
            if(raceEngine!=null){
                if(!car.Finished&&!raceEngine.isPlaying)raceEngine.Play();
                raceEngine.pitch=Mathf.Lerp(raceEngine.pitch,.64f+car.Speed*.040f,Mathf.Clamp01(dt*5));
                raceEngine.volume=Mathf.Lerp(raceEngine.volume,car.Finished?0:.08f+car.Speed*.0032f,Mathf.Clamp01(dt*5));
            }
            if(car.Boosting&&!wasBoosting&&raceFx!=null&&nitroClip!=null)raceFx.PlayOneShot(nitroClip,.22f);wasBoosting=car.Boosting;
        }
    }
}
