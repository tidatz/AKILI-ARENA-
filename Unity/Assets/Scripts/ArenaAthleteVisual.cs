using System;
using System.Collections.Generic;
using UnityEngine;

namespace AkiliArena {
    public partial class ArenaWorld {
        // Imported anatomy + weighted skeleton; no copied competitor models or motion clips.
        sealed class HumanRig {
            public Transform root,model;
            public readonly Dictionary<string,Transform> bones=new Dictionary<string,Transform>(StringComparer.OrdinalIgnoreCase);
            public readonly Dictionary<Transform,Quaternion> rest=new Dictionary<Transform,Quaternion>();
            public Vector3 modelRestPosition;
            public Quaternion modelRestRotation;
            public float phase;
            public bool Ready=>bones.ContainsKey("pelvis")&&bones.ContainsKey("head")&&bones.ContainsKey("thigh_l")&&bones.ContainsKey("calf_l")&&bones.ContainsKey("foot_l")&&bones.ContainsKey("upperarm_l")&&bones.ContainsKey("lowerarm_l")&&bones.ContainsKey("hand_l")&&bones.ContainsKey("thigh_r")&&bones.ContainsKey("calf_r")&&bones.ContainsKey("foot_r")&&bones.ContainsKey("upperarm_r")&&bones.ContainsKey("lowerarm_r")&&bones.ContainsKey("hand_r");
            public void Restore(){foreach(var pair in rest)if(pair.Key!=null)pair.Key.localRotation=pair.Value;model.localPosition=modelRestPosition;model.localRotation=modelRestRotation;}
            public void Aim(string parent,string child,Vector3 localDirection){
                if(!bones.TryGetValue(parent,out var a)||!bones.TryGetValue(child,out var b))return;
                Vector3 now=b.position-a.position,goal=root.TransformDirection(localDirection);
                if(now.sqrMagnitude<.000001f||goal.sqrMagnitude<.000001f)return;
                a.rotation=Quaternion.FromToRotation(now.normalized,goal.normalized)*a.rotation;
            }
        }
        readonly Dictionary<string,Material> humanMaterials=new Dictionary<string,Material>();
        Material HumanMaterial(string kind,Color color,float gloss){
            string key=kind+":"+ColorUtility.ToHtmlStringRGBA(color);
            if(humanMaterials.TryGetValue(key,out var old))return old;
            var template=Resources.Load<Material>("ArenaMaterial");
            var shader=Shader.Find("Standard")??Shader.Find("Diffuse");
            var m=template!=null?new Material(template):shader!=null?new Material(shader):null;
            if(m==null)return null;
            m.name=key;m.color=color;if(m.HasProperty("_Glossiness"))m.SetFloat("_Glossiness",gloss);
            if(m.HasProperty("_Metallic"))m.SetFloat("_Metallic",0);
            humanMaterials.Add(key,m);return m;
        }
        Actor ImportedHuman(Athlete p,int index,bool boxer){
            var prefab=Resources.Load<GameObject>("ArenaAthlete");if(prefab==null)return null;
            var root=new GameObject(p.name);root.transform.SetParent(stage,false);
            var model=Instantiate(prefab,root.transform,false);
            var rig=new HumanRig{root=root.transform,model=model.transform,phase=index*.7f};
            foreach(var bone in model.GetComponentsInChildren<Transform>(true)){
                string name=bone.name;int colon=name.LastIndexOf(':');if(colon>=0)name=name.Substring(colon+1);
                if(!rig.bones.ContainsKey(name))rig.bones.Add(name,bone);
                if(bone!=model.transform)rig.rest[bone]=bone.localRotation;
            }
            var skinRenderers=model.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            var renderers=model.GetComponentsInChildren<Renderer>(true);
            if(!rig.Ready||skinRenderers.Length<2||renderers.Length==0){
                Debug.LogError("ArenaAthlete rig or skin missing. Check the FBX import.");root.SetActive(false);Destroy(root);return null;
            }
            if(rig.bones.TryGetValue("ball_l",out var toe)&&rig.bones.TryGetValue("foot_l",out var foot)){
                if(root.transform.InverseTransformDirection(toe.position-foot.position).z<0)
                    model.transform.localRotation=Quaternion.Euler(0,180,0)*model.transform.localRotation;
            }
            Color kit=Skin(p,index);
            var tone=new[]{new Color32(112,67,43,255),new Color32(162,102,64,255),new Color32(89,53,37,255),new Color32(193,135,92,255)};
            var skin=tone[index%tone.Length];
            Bounds bounds=renderers[0].bounds;
            foreach(var renderer in renderers){
                bounds.Encapsulate(renderer.bounds);
                string obj=renderer.name.ToLowerInvariant();
                if(obj.Contains("boxingglove"))renderer.gameObject.SetActive(boxer);
                if(obj.Contains("barehands"))renderer.gameObject.SetActive(!boxer);
                var mm=renderer.sharedMaterials;
                for(int j=0;j<mm.Length;j++){
                    if(mm[j]==null)continue;string n=mm[j].name.ToLowerInvariant();Material replacement=null;
                    if(n.Contains("arenaskin"))replacement=HumanMaterial("skin",skin,.21f);
                    else if(n.Contains("arenakittop")||n.Contains("arenaglove"))replacement=HumanMaterial("kit",kit,.19f);
                    else if(n.Contains("arenakitlegs"))replacement=HumanMaterial("legs",new Color32(16,28,44,255),.12f);
                    else if(n.Contains("arenakittrim"))replacement=HumanMaterial("trim",gold,.19f);
                    else if(n.Contains("arenahair"))replacement=HumanMaterial("hair",new Color32(29,23,19,255),.06f);
                    else if(n.Contains("arenaeyeiris"))replacement=HumanMaterial("iris",new Color32(49,30,21,255),.36f);
                    else if(n.Contains("arenaeyewhite"))replacement=HumanMaterial("eye",new Color32(228,222,208,255),.28f);
                    else if(n.Contains("arenashoe"))replacement=HumanMaterial("boot",new Color32(23,34,46,255),.17f);
                    else if(n.Contains("arenasole"))replacement=HumanMaterial("sole",new Color32(218,226,227,255),.17f);
                    if(replacement!=null)mm[j]=replacement;
                }
                renderer.sharedMaterials=mm;
                if(renderer is SkinnedMeshRenderer sr)sr.updateWhenOffscreen=false;
            }
            if(bounds.size.y<.01f||float.IsNaN(bounds.size.y)||float.IsInfinity(bounds.size.y)){
                Debug.LogError("ArenaAthlete invalid rendered bounds.");root.SetActive(false);Destroy(root);return null;
            }
            float desiredHeight=1.81f+((index%3)-1)*.035f;
            float scale=desiredHeight/bounds.size.y;
            model.transform.localScale*=scale;
            // Initial root is at stage origin (no gameplay rotation applied yet).
            Vector3 localBase=root.transform.InverseTransformPoint(new Vector3(bounds.center.x,bounds.min.y,bounds.center.z));
            model.transform.localPosition-=localBase*scale;
            rig.modelRestPosition=model.transform.localPosition;rig.modelRestRotation=model.transform.localRotation;
            return new Actor{root=root,limbs=Array.Empty<Transform>(),human=rig,previousHealth=p.health,observedProgress=p.progress,lastStateTime=Time.unscaledTime};
        }
        static Vector3 Dir(float x,float pitch){float a=pitch*Mathf.Deg2Rad;return new Vector3(x,-Mathf.Cos(a),Mathf.Sin(a));}
        void PoseSprint(Actor a,float dt){
            var rig=a.human;rig.Restore();
            float speed=a.finished?0:Mathf.Clamp(a.speed,0,13);
            float strength=Mathf.Clamp01(speed/3f);
            float cadence=Mathf.Lerp(0,2.8f,Mathf.Clamp01(speed/8f));
            rig.phase+=dt*cadence*2*Mathf.PI;
            float phase=rig.phase,s=Mathf.Sin(phase),c=Mathf.Cos(phase);
            // Runner's hips, torso lean, knees/ankles and elbows articulate via the weighted skeleton.
            float lean=Mathf.Lerp(0,11,strength);
            rig.model.localPosition=rig.modelRestPosition+Vector3.up*(Mathf.Abs(c)*.036f*strength);
            rig.Aim("pelvis","spine_01",new Vector3(.026f*s*strength,1,.06f*strength));
            rig.Aim("spine_01","spine_02",new Vector3(0,1,Mathf.Tan(lean*Mathf.Deg2Rad)));
            float left=39*s*strength-6*strength,right=-39*s*strength-6*strength;
            rig.Aim("thigh_l","calf_l",Dir(.035f,left));
            rig.Aim("thigh_r","calf_r",Dir(-.035f,right));
            rig.Aim("calf_l","foot_l",Dir(.02f,left-12*strength-68*Mathf.Max(0,-c)*strength));
            rig.Aim("calf_r","foot_r",Dir(-.02f,right-12*strength-68*Mathf.Max(0,c)*strength));
            rig.Aim("foot_l","ball_l",new Vector3(0,-.24f+.35f*Mathf.Max(0,-c)*strength,1));
            rig.Aim("foot_r","ball_r",new Vector3(0,-.24f+.35f*Mathf.Max(0,c)*strength,1));
            rig.Aim("upperarm_l","lowerarm_l",Dir(.12f,-32*s*strength-10));
            rig.Aim("upperarm_r","lowerarm_r",Dir(-.12f,32*s*strength-10));
            rig.Aim("lowerarm_l","hand_l",new Vector3(-.12f,.3f+.32f*s*strength,.82f));
            rig.Aim("lowerarm_r","hand_r",new Vector3(.12f,.3f-.32f*s*strength,.82f));
        }
        void PoseBoxing(Actor a,float dt){
            var rig=a.human;rig.Restore();rig.phase+=dt*4.2f;
            float sway=Mathf.Sin(rig.phase),bob=Mathf.Sin(rig.phase*1.8f)*.018f;
            float punch=a.punchUntil>Time.time?Mathf.Sin(Mathf.PI*Mathf.Clamp01((a.punchUntil-Time.time)/.40f)):0f;
            float hit=a.hitUntil>Time.time?Mathf.Clamp01((a.hitUntil-Time.time)/.35f):0f;
            float crouch=a.dodge ? .16f : a.health<=0 ? .42f : .035f;
            rig.model.localPosition=rig.modelRestPosition+new Vector3(.028f*sway+(a.dodge ? .16f : 0),bob-crouch,-.12f*hit);
            rig.model.localRotation=Quaternion.Euler(-7f*punch+12f*hit,8f*sway+18f*punch,6f*hit)*rig.modelRestRotation;
            rig.Aim("pelvis","spine_01",new Vector3(.07f*sway,1,a.dodge ? .22f : .06f));
            rig.Aim("thigh_l","calf_l",Dir(.03f,12f+(a.dodge?18:0)));
            rig.Aim("thigh_r","calf_r",Dir(-.05f,-10f+(a.dodge?14:0)));
            rig.Aim("calf_l","foot_l",Dir(.02f,-14f-(a.dodge?22:0)));
            rig.Aim("calf_r","foot_r",Dir(-.02f,-18f-(a.dodge?22:0)));
            Vector3 guardL=new Vector3(.16f,-.66f,.55f),guardR=new Vector3(-.16f,-.66f,.55f);
            float guardRaise=a.block ? .35f : 0;
            Vector3 foreL=new Vector3(-.13f,.82f+guardRaise,.36f),foreR=new Vector3(.13f,.82f+guardRaise,.36f);
            if(a.rightStrike){
                guardR=Vector3.Lerp(guardR,new Vector3(-.02f,-.02f,1),punch);
                foreR=Vector3.Lerp(foreR,new Vector3(.02f,.01f,1),punch);
            }else{
                guardL=Vector3.Lerp(guardL,new Vector3(.02f,-.02f,1),punch);
                foreL=Vector3.Lerp(foreL,new Vector3(-.02f,.01f,1),punch);
            }
            rig.Aim("upperarm_l","lowerarm_l",guardL);rig.Aim("upperarm_r","lowerarm_r",guardR);
            rig.Aim("lowerarm_l","hand_l",foreL);rig.Aim("lowerarm_r","hand_r",foreR);
        }
        void ClearHumanMaterials(){foreach(var m in humanMaterials.Values)if(m!=null)Destroy(m);humanMaterials.Clear();}
    }
}
