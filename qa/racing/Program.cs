using System;
using System.Linq;
using AkiliArena;

static class Program {
    static int checks;
    static void Assert(bool ok,string name){if(!ok)throw new Exception(name);checks++;Console.WriteLine("PASS "+name);}
    static void Steps(ArcadeRaceDrive d,int ticks){for(int i=0;i<ticks;i++)d.Step50ms();}
    static void DriveToTarget(ArcadeRaceDrive d){
        var car=d.Cars[0];
        int next=Math.Min(car.Passed,ArcadeRaceDrive.GateCount-1);
        float target=ArcadeRaceDrive.Lane(d.Gates[next].Target);
        d.Throttle=1;d.Steering=ArcadeRaceDrive.Clamp((target-car.Offset)*.75f-car.LateralSpeed*.18f,-1,1);
        if(car.Focus>=100)d.Boost();
    }
    static void Main(){
        var d=new ArcadeRaceDrive(1,26);
        Steps(d,60);Assert(d.Cars[0].Progress==0,"No gas: player stays stationary");
        Assert(d.Cars.Skip(1).All(p=>p.Progress>0),"Opponents drive independently");
        d.Boost();Steps(d,1);Assert(!d.Cars[0].Boosting,"Nitro locked without earned focus");
        d.Throttle=1;Steps(d,50);var speed=d.Cars[0].Speed;
        Assert(speed>20&&d.Cars[0].Progress>0,"Gas accelerates and advances player");
        var shift=d.Cars[0].Offset;d.Steering=1;Steps(d,12);
        Assert(d.Cars[0].Offset>shift+1,"Steering moves player laterally");
        d.Throttle=0;d.Brake=1;Steps(d,30);Assert(d.Cars[0].Speed<speed*.5,"Brake reduces speed");
        d.ClearControls();Assert(d.Throttle==0&&d.Brake==0&&d.Steering==0,"Input release clears all controls");
        d=new ArcadeRaceDrive(0,17);d.Throttle=1;d.Steering=-1;Steps(d,220);
        Assert(d.Cars[0].OffRoad&&Math.Abs(d.Cars[0].Offset)<=ArcadeRaceDrive.HalfRoad+1.3f,"Road edge bounded and penalized");
        // Verify a deliberately missed gate is processed once and penalized.
        d=new ArcadeRaceDrive(0,2);d.Throttle=1;
        while(d.Cars[0].Passed==0){var c=d.Cars[0];float target=ArcadeRaceDrive.Lane((d.Gates[0].Target+1)%3);
            d.Steering=ArcadeRaceDrive.Clamp((target-c.Offset)*.75f-c.LateralSpeed*.18f,-1,1);d.Step50ms();}
        Assert(d.Cars[0].Wrong==1&&d.Cars[0].Correct==0,"Wrong gate is counted once, no nitro earned");
        d.ClearControls();Steps(d,4);Assert(d.Cars[0].Wrong==1,"Gate cannot be repeated");
        var collision=new ArcadeRaceDrive(1,3);
        collision.Cars[0].Progress=12;collision.Cars[0].Offset=0;collision.Cars[0].Speed=25;
        collision.Cars[1].Progress=15;collision.Cars[1].Offset=0;collision.Cars[1].Speed=15;
        collision.Step50ms();Assert(collision.Cars[0].ContactSeconds>0&&collision.Cars[0].Speed<25,"Rear contact slows car rather than passing through");
        Assert(Enumerable.Range(1,8).Any(i=>Math.Abs(ArcadeRaceDrive.Center(i*100,0)-ArcadeRaceDrive.Center(i*100,1))>4),"Circuit geometry is distinct");
        // Drive 4 levels using actual continuous inputs; verify earned nitro and completion.
        for(int track=0;track<2;track++)for(int level=0;level<4;level++){
            var session=new PracticeSession("racing",level,true,7331+track*173+level,track);
            var race=session.Drive;bool boosted=false;
            for(int tick=0;tick<2100&&session.view.room.status!="done";tick++){
                DriveToTarget(race);session.Advance(.05f);boosted|=race.Cars[0].Boosting;
            }
            var r=session.view.room;
            Assert(r.status=="done"&&race.Cars[0].Finished&&r.results.Length==4,"Track "+track+" level "+level+" completes race");
            Assert(race.Cars[0].Correct==ArcadeRaceDrive.GateCount&&race.Cars[0].Wrong==0&&boosted,"Track "+track+" level "+level+" all gates and earned nitro");
            Assert(r.results.All(x=>x.reward==0)&&session.view.user.coins==0&&session.view.user.lp==0&&session.view.user.xp==0,"Track "+track+" level "+level+" no online economy rewards");
        }
        d=new ArcadeRaceDrive(0,6);Steps(d,1900);Assert(d.Done&&!d.Cars[0].Finished,"Idle race terminates without fake finish");
        var a=new ArcadeRaceDrive(2,42);var b=new ArcadeRaceDrive(2,42);
        for(int i=0;i<900;i++){DriveToTarget(a);DriveToTarget(b);a.Step50ms();b.Step50ms();}
        Assert(a.Cars.Zip(b.Cars,(x,y)=>x.Progress==y.Progress&&x.Offset==y.Offset&&x.Correct==y.Correct&&x.FinishMs==y.FinishMs).All(x=>x),"Same inputs and seed give same results");
        // Regression: existing other two offline sports must still finish and have no rewards.
        foreach(string mode in new[]{"boxing","sprint"})for(int level=0;level<4;level++){
            var session=new PracticeSession(mode,level,true,500+level);var r=session.view.room;var self=r.players[0];
            for(int tick=0;tick<2600&&r.status!="done";tick++){
                session.Advance(.05f);if(r.status!="active")continue;
                if(mode=="sprint")session.Press(r.pattern[self.stepIndex%r.pattern.Length]);else if(tick%12==0)session.Press("attack");
            }
            Assert(r.status=="done"&&r.results.All(x=>x.reward==0)&&(mode=="boxing"?self.score>0:self.correct>0),mode+" level "+level+" unchanged offline path");
        }
        Console.WriteLine(checks+" checks passed.");
    }
}
