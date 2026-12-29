using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using System;

namespace AkiliArena {
    // A separate captured pointer for each pad lets a driver steer while braking.
    public sealed class ArenaPad:MaskableGraphic,IPointerDownHandler,IPointerUpHandler,IDragHandler,IInitializePotentialDragHandler {
        public string icon;
        public Action<float> change;
        int? owner;
        float start,value;
        bool analog=>icon=="wheel"||icon=="move";
        public void OnInitializePotentialDrag(PointerEventData e){e.useDragThreshold=false;}
        public void OnPointerDown(PointerEventData e){
            if(owner.HasValue)return;
            owner=e.pointerId;start=e.position.x;
            Set(analog?0:1);
        }
        public void OnDrag(PointerEventData e){
            if(owner!=e.pointerId||!analog)return;
            float radius=rectTransform.rect.width*canvas.scaleFactor*.38f;
            float raw=Mathf.Clamp((e.position.x-start)/Mathf.Max(1,radius),-1,1);
            if(icon=="wheel"){
                float t=Mathf.Clamp01((Mathf.Abs(raw)-.045f)/.955f);
                raw=Mathf.Sign(raw)*t*(.46f+.54f*t);
            }
            Set(raw);
        }
        public void OnPointerUp(PointerEventData e){if(owner==e.pointerId)Release();}
        protected override void OnDisable(){Release();base.OnDisable();}
        void OnApplicationFocus(bool active){if(!active)Release();}
        void Release(){if(!owner.HasValue)return;owner=null;Set(0);}
        void Set(float v){value=v;change?.Invoke(v);SetVerticesDirty();}
        protected override void OnPopulateMesh(VertexHelper vh){
            vh.Clear();
            Rect rect=rectTransform.rect;
            float scale=Mathf.Min(rect.width,rect.height)*.48f;
            Color ink=owner.HasValue?new Color(.04f,.09f,.12f):color;
            Color fill=owner.HasValue?color:new Color(.025f,.09f,.16f,.76f);
            void Point(Vector2 p,Color tint){
                Vector2 v=rect.center+scale*p;
                vh.AddVert(new Vector3(v.x,v.y,0),tint,Vector2.zero);
            }
            void Line(float ax,float ay,float bx,float by,float w=.085f){
                Vector2 a=new Vector2(ax,ay),b=new Vector2(bx,by);
                if(icon=="wheel"){
                    Quaternion q=Quaternion.Euler(0,0,-value*110);
                    a=q*(Vector3)a;b=q*(Vector3)b;
                }
                Vector2 n=Vector2.Perpendicular(b-a).normalized*w*.5f;
                int k=vh.currentVertCount;
                Point(a+n,ink);Point(b+n,ink);Point(b-n,ink);Point(a-n,ink);
                vh.AddTriangle(k,k+1,k+2);vh.AddTriangle(k,k+2,k+3);
            }
            void Ring(float radius,float w){
                for(int j=0;j<44;j++){
                    float a=j*2*Mathf.PI/44,b=(j+1)*2*Mathf.PI/44;
                    Line(radius*Mathf.Cos(a),radius*Mathf.Sin(a),radius*Mathf.Cos(b),radius*Mathf.Sin(b),w);
                }
            }
            Point(Vector2.zero,fill);
            for(int j=0;j<=44;j++){
                float a=j*2*Mathf.PI/44;
                Point(new Vector2(Mathf.Cos(a),Mathf.Sin(a)),fill);
                if(j>0)vh.AddTriangle(0,j+1,j);
            }
            Ring(.967f,.026f);
            switch(icon){
                case "wheel":
                    Ring(.78f,.105f);Ring(.18f,.09f);Line(0,-.18f,0,-.78f);
                    Line(-.18f,0,-.77f,.16f);Line(.18f,0,.77f,.16f);Line(0,.66f,0,.9f);break;
                case "gas":case "brake":
                    float x=icon=="gas" ? .31f:.62f,y=icon=="gas" ? .64f:.32f;
                    Line(-x,-y,x,-y);Line(-x,y,x,y);Line(-x,-y,-x,y);Line(x,-y,x,y);
                    for(float f=-x+.16f;f<x-.08f;f+=.16f)Line(f,-y+.13f,f,y-.13f,.05f);break;
                case "boost":case "focus":
                    Line(.21f,.61f,-.34f,-.05f,.15f);Line(-.34f,-.05f,.31f,.05f,.13f);Line(.31f,.05f,-.23f,-.61f,.15f);break;
                case "block":
                    Line(-.5f,.42f,0,.6f);Line(0,.6f,.5f,.42f);Line(.5f,.42f,.39f,-.23f);Line(.39f,-.23f,0,-.61f);
                    Line(0,-.61f,-.39f,-.23f);Line(-.39f,-.23f,-.5f,.42f);break;
                case "attack":
                    for(int i=0;i<4;i++)Line(-.39f+i*.24f,.04f,-.39f+i*.24f,.45f-.04f*i,.17f);
                    Line(-.45f,-.06f,.40f,-.06f,.23f);Line(-.27f,-.3f,.24f,-.3f,.28f);Line(-.30f,-.55f,.28f,-.55f);break;
                case "counter":
                    Line(-.55f,.25f,.45f,.25f);Line(.45f,.25f,.45f,-.33f);Line(.45f,-.33f,-.2f,-.33f);
                    Line(-.55f,.25f,-.24f,.56f);Line(-.55f,.25f,-.24f,-.04f);break;
                case "L":case "R":
                    float side=icon=="L"?-1:1;
                    Line(.08f*side,-.5f,-.1f*side,-.21f,.3f);
                    Line(-.1f*side,.04f,.12f*side,.49f,.44f);break;
                default:
                    foreach(float sideX in new[]{-1f,1f}){
                        Line(.58f*sideX,0,.23f*sideX,.35f);
                        Line(.58f*sideX,0,.23f*sideX,-.35f);
                    }
                    if(icon=="move")Line(-.55f,0,.55f,0);break;
            }
        }
    }
}
