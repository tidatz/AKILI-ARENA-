using System;
using System.Collections.Generic;
using UnityEngine;
namespace AkiliArena {
    public partial class ArenaWorld {
        static bool Manual(Room r)=>r.mode=="racing"&&r.id.StartsWith("practice-",StringComparison.Ordinal)&&r.distance==CoastDrive.Length;
        Transform Surface(Transform parent,string key,Color tint,Func<Mesh> make){
            if(!meshes.TryGetValue(key,out var mesh)){mesh=make();mesh.name=key;meshes[key]=mesh;}
            var o=new GameObject(key,typeof(MeshFilter),typeof(MeshRenderer));o.transform.SetParent(parent,false);
            o.GetComponent<MeshFilter>().sharedMesh=mesh;o.GetComponent<MeshRenderer>().sharedMaterial=Mat(tint);return o.transform;
        }
        Mesh Geometry(List<Vector3> vertices,List<int> triangles,List<Vector2> uv=null){
            var mesh=new Mesh();mesh.SetVertices(vertices);mesh.SetTriangles(triangles,0);
            if(uv!=null)mesh.SetUVs(0,uv);
            mesh.RecalculateNormals();mesh.RecalculateBounds();return mesh;
        }
        void Strip(string key,float left,float right,float h,Color c,int spacing=1){
            var obj=Surface(stage,key,c,()=>{
                var v=new List<Vector3>();var t=new List<int>();var uv=new List<Vector2>();
                for(int z=-32;z<=CoastDrive.Length+60;z+=2){
                    int k=v.Count;float x=CoastDrive.X(z);
                    v.Add(new Vector3(x+left,h,z));v.Add(new Vector3(x+right,h,z));
                    uv.Add(new Vector2(0,z*.5f));uv.Add(new Vector2((right-left)*.5f,z*.5f));
                    if(k>0&&Math.Abs(z/2)%spacing==0)t.AddRange(new[]{k-2,k,k-1,k-1,k,k+1});
                }
                return Geometry(v,t,uv);
            });
            if(key=="Coastal asphalt"){
                var m=TrackMaterial(true,2,2);m.mainTextureScale=Vector2.one;
                obj.GetComponent<Renderer>().sharedMaterial=m;
            }
        }
        Mesh Palm(){
            var v=new List<Vector3>();var t=new List<int>();
            for(int i=0;i<14;i++){
                float phi=i*2.4f;
                var forward=new Vector3(Mathf.Sin(phi),0,Mathf.Cos(phi));
                var side=Vector3.Cross(Vector3.up,forward);
                for(int n=0;n<8;n++){
                    float f=n/7f;
                    var point=forward*(3.7f*f)+Vector3.up*(Mathf.Sin(f*Mathf.PI)*1.45f-f*f*(1+i%4*.46f));
                    int k=v.Count;
                    v.Add(point-side*(Mathf.Sin(f*3.14f)*.38f));v.Add(point+side*(Mathf.Sin(f*3.14f)*.38f));
                    if(n>0)t.AddRange(new[]{k-2,k,k-1,k-1,k,k+1,k-1,k,k-2,k+1,k,k-1});
                }
            }
            return Geometry(v,t);
        }
        void CoastalStage(){
            RenderSettings.fog=true;RenderSettings.fogMode=FogMode.Linear;
            RenderSettings.fogColor=cam.backgroundColor=new Color32(158,197,212,255);
            RenderSettings.fogStartDistance=42;RenderSettings.fogEndDistance=235;
            Strip("Coastal asphalt",-7.5f,7.5f,.08f,road);
            Strip("Beach",-15,14,.04f,new Color32(191,155,103,255));
            Strip("Lagoon",-350,-14,-.14f,new Color32(19,136,160,255));
            Strip("Slope",14,350,0,new Color32(64,104,68,255));
            foreach(int side in new[]{-1,1}){
                Strip("Lane "+side,side*2.4f-.06f,side*2.4f+.06f,.105f,white,4);
                Strip("Edge "+side,side*7.28f-.09f,side*7.28f+.09f,.105f,white);
                Strip("Curb "+side,side*7.92f-.34f,side*7.92f+.34f,.095f,white);
                Strip("Curb paint "+side,side*7.92f-.34f,side*7.92f+.34f,.107f,new Color32(226,67,43,255),2);
                for(int z=10;z<CoastDrive.Length+30;z+=side==1?21:53){
                    float x=CoastDrive.X(z)+side*12,h=6+z%6;
                    Primitive(stage,PrimitiveType.Cylinder,"Trunk",new Vector3(x,h*.5f,z),new Vector3(.32f,h*.5f,.32f),new Color32(97,71,54,255));
                    var crown=Surface(stage,"Fronds",new Color32(32,103,70,255),Palm);
                    crown.localPosition=new Vector3(x,h,z);crown.localRotation=Quaternion.Euler(0,z*17,0);
                }
            }
            foreach(int z in CoastDrive.Gates){
                var gate=Joint(stage,"Checkpoint",new Vector3(CoastDrive.X(z),0,z));
                for(int lane=-1;lane<=1;lane++){
                    var tint=lane==0?gold:lane==-1?teal:new Color32(245,90,150,255);
                    float x=lane*4.8f;
                    foreach(int side in new[]{-1,1})Cube(gate,"Support",new Vector3(x+side*2.33f,2.5f,0),new Vector3(.09f,5,.1f),tint);
                    Cube(gate,"Panel",new Vector3(x,4.45f,0),new Vector3(4.7f,1.2f,.15f),road);
                    for(int k=0;k<lane+2;k++)Cube(gate,"Count",new Vector3(x+.4f*(k-(lane+1)*.5f),4.45f,-.1f),new Vector3(.24f,.84f,.1f),tint);
                }
            }
            for(int i=0;i<30;i++)Cube(stage,"Finish",new Vector3(CoastDrive.X(CoastDrive.Length)+i*.5f-7.25f,.11f,CoastDrive.Length),new Vector3(.5f,.03f,1),i%2==0?road:white);
        }
    }
}
