using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace AkiliArena {
    // Independent pointer sets allow steering and acceleration with two thumbs.
    public sealed class ArenaHoldControl : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler {
        readonly HashSet<int> fingers=new HashSet<int>();
        Image image;Color idle,pressed;
        public bool Held=>fingers.Count>0;
        public void SetColors(Image graphic,Color normal,Color active){image=graphic;idle=normal;pressed=active;Paint();}
        public void OnPointerDown(PointerEventData e){fingers.Add(e.pointerId);Paint();}
        public void OnPointerUp(PointerEventData e){fingers.Remove(e.pointerId);Paint();}
        public void OnPointerExit(PointerEventData e){fingers.Remove(e.pointerId);Paint();}
        public void ResetHold(){fingers.Clear();Paint();}
        void OnDisable(){ResetHold();}
        void Paint(){if(image!=null)image.color=Held?pressed:idle;}
    }
}
