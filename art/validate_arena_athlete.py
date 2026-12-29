"""Validate actual exported FBX rig using Blender reimport, not a Unity/device test."""
import bpy, sys, json, math
from pathlib import Path
from mathutils import Vector
file=Path(sys.argv[sys.argv.index('--')+1])
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.fbx(filepath=str(file))
armatures=[o for o in bpy.context.scene.objects if o.type=='ARMATURE']
assert len(armatures)==1
rig=armatures[0]
expected=['pelvis','head','thigh_l','thigh_r','calf_l','calf_r','foot_l','foot_r','upperarm_l','upperarm_r','lowerarm_l','lowerarm_r','hand_l','hand_r']
assert len(rig.data.bones)==53 and all(k in rig.data.bones for k in expected)
meshes={o.name:o for o in bpy.context.scene.objects if o.type=='MESH'}
assert set(meshes)=={'ArenaAthleteBody','ArenaBareHands','ArenaBoxingGlove_l','ArenaBoxingGlove_r','ArenaTrainer_l','ArenaTrainer_r'},meshes
triangle_count=0;vertex_count=0;max_influences=0
for o in meshes.values():
    assert any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers),o.name
    assert o.data.materials and all(m is not None for m in o.data.materials),o.name
    for v in o.data.vertices:
        weights=[g.weight for g in v.groups if g.weight>0]
        assert 0<len(weights)<=4,o.name
        assert abs(sum(weights)-1)<.01,(o.name,v.index,sum(weights))
        max_influences=max(max_influences,len(weights))
    o.data.calc_loop_triangles();triangle_count+=len(o.data.loop_triangles);vertex_count+=len(o.data.vertices)
assert triangle_count<20000
body=meshes['ArenaAthleteBody']; deps=bpy.context.evaluated_depsgraph_get()
def positions(o):
    ob=o.evaluated_get(deps);return [ob.matrix_world@v.co for v in ob.data.vertices]
before=positions(body);hand_before=positions(meshes['ArenaBoxingGlove_l'])
bone=rig.pose.bones['upperarm_l'];bone.rotation_mode='XYZ';bone.rotation_euler.x=.65
rig.pose.bones['thigh_r'].rotation_mode='XYZ';rig.pose.bones['thigh_r'].rotation_euler.z=.4
bpy.context.view_layer.update()
after=positions(body);hand_after=positions(meshes['ArenaBoxingGlove_l'])
deformed=sum((a-b).length>.005 for a,b in zip(before,after))
assert deformed>400
assert sum((a-b).length>.005 for a,b in zip(hand_before,hand_after))>100
assert all(math.isfinite(c) for v in after for c in v)
print('ARENA_ATHLETE_FBX_PASS '+json.dumps({'bones':len(rig.data.bones),'meshes':sorted(meshes),'vertices':vertex_count,'triangles':triangle_count,'max_weights':max_influences,'unweighted':0,'deformed_body_vertices':deformed,'glove_follows_bone':True}))
