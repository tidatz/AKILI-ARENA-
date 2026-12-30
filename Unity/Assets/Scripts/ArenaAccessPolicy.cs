using System;

namespace AkiliArena {
    // Connection and request leases contain no token and are safe to exercise without Unity.
    public sealed class ArenaRequestFence {
        public int Session {get;private set;}
        public int Snapshot {get;private set;}
        public void NewSession(){Session++;Snapshot++;}
        public void Mutation(){Snapshot++;}
        public bool IsSession(int session)=>session==Session;
        public bool IsSnapshot(int session,int snapshot)=>session==Session&&snapshot==Snapshot;
    }
    public static class ArenaAccessPolicy {
        public static bool Fresh(bool signedIn,bool connectionError,float elapsed)=>signedIn&&!connectionError&&elapsed>=0&&elapsed<=5;
        public static string Message(string path,long code,string known,bool english){
            string L(string sw,string en)=>english?en:sw;
            if(code==401)return path=="login"?L("Hakiki email na nenosiri.","Check email and password."):L("Muda wa kuingia umeisha. Ingia tena.","Session expired. Sign in again.");
            if(code==429)return L("Subiri dakika moja kisha ujaribu tena.","Wait one minute, then try again.");
            switch(known){
                case "Private rooms are not enabled.":return L("Vyumba binafsi bado havijafunguliwa.","Private rooms are not enabled yet.");
                case "Private invitation unavailable.":return L("Mwaliko haupatikani au umeisha.","Invitation unavailable or expired.");
                case "Private room is full.":return L("Chumba binafsi kimejaa.","Private room is full.");
                case "A valid player invitation is required.":
                case "Invitation invalid, expired, or already used.":return L("Hakiki msimbo wa mwaliko; unaweza kuwa umeisha au kutumika.","Check the invitation code; it may be expired or used.");
                case "Use the secure admin setup page.":return L("Email hii ni ya admin. Tumia akaunti ya mchezaji.","This email is for an admin. Use a player account.");
                case "Account already exists.":return L("Email hii imesajiliwa. Chagua Ingia.","Already registered. Select Sign in.");
                case "Invalid or expired verification code.":return L("Msimbo si sahihi au muda umeisha. Anza usajili tena ikiwa umeisha.","Invalid or expired code. Restart registration if expired.");
                case "Email delivery unavailable. Try later.":return L("Barua pepe haikutumwa. Jaribu tena baadaye.","Email could not be sent. Try again later.");
                case "Registration capacity reached.":return L("Nafasi za usajili zimejaa. Mazoezi bado ni bure.","Registration is full. Practice is still free.");
                case "New online racing is not enabled.":return L("Mbio mpya za online hazijafunguliwa. Cheza mazoezi bure.","New online racing is not enabled. Play free practice.");
                case "League event is not open.":return L("Ligi haijafunguliwa au imeisha.","League is not open or has ended.");
                case "Coins hazitoshi.":
                case "Coins hazitoshi. Chukua zawadi ya kila siku ikiwa inapatikana.":return L("AC hazitoshi. Angalia zawadi au cheza mazoezi bure.","Not enough AC. Check rewards or play free practice.");
                case "Ondoka kwenye chumba cha sasa kwanza.":return L("Ondoka kwenye chumba cha sasa kwanza.","Leave your current room first.");
                case "Mechi imeanza. Chagua Acha kuthibitisha.":return L("Mechi imeanza. Chagua Acha kuthibitisha.","Match has started. Select Leave to confirm.");
                case "Chumba kimebadilika.":return L("Chumba kimebadilika. Subiri hali isasishwe.","Room changed. Wait for refresh.");
                case "Invalid password.":return L("Hakiki nenosiri lako la sasa.","Check your current password.");
                case "Check the current password and choose a new one (12–128 characters).":return L("Hakiki nenosiri la sasa, chagua jipya lenye herufi 12–128.","Check your current password; choose a new one (12–128 characters).");
                case "Finish your active match first.":return L("Maliza mechi inayoendelea kwanza.","Finish the active match first.");
                case "Confirm DELETE and enter your current password.":return L("Andika DELETE na nenosiri lako la sasa.","Type DELETE and enter your current password.");
            }
            if(code>=500)return L("Huduma haipatikani kwa sasa. Jaribu baadaye.","Service unavailable now. Try again later.");
            if(code==403)return L("Ombi hili haliruhusiwi kwa akaunti hii.","This account cannot perform that action.");
            if(code==409)return L("Hali imebadilika. Hakiki taarifa kabla ya kujaribu tena.","State changed. Refresh before retrying.");
            if(code==400)return L("Hakiki taarifa ulizoingiza.","Check the details you entered.");
            return L("Ombi halikuthibitishwa. Jaribu tena.","Request not confirmed. Try again.");
        }
    }
}
