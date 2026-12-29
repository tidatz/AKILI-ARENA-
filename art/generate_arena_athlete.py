"""Generate a clothed, skinned game-ready athlete using CC0 MPFB2 mesh/rig assets.
Run: blender -b -t 2 --python art/generate_arena_athlete.py -- /path/to/mpfb2 /path/to/ArenaAthlete.fbx
Produces an FBX, a proof PNG and JSON only from the pinned free graphical assets and original kit/materials.
"""
import bpy, bmesh, sys, os, json, gzip, math
from mathutils import Vector, Quaternion
from pathlib import Path

src=Path(sys.argv[sys.argv.index('--')+1]); out=Path(sys.argv[sys.argv.index('--')+2]).resolve()
data=src/'src/mpfb/data'; out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
verts=[]; uv=[]; faces=[];groups={}; group=''
for line in (data/'3dobjs/base.obj').read_text().splitlines():
    if line.startswith('v '):verts.append(Vector(tuple(map(float,line.split()[1:4]))))
    elif line.startswith('vt '):uv.append(tuple(map(float,line.split()[1:3])))
    elif line.startswith('g '):group=line.split()[1];groups.setdefault(group,set())
    elif line.startswith('f '):
        tokens=[t.split('/') for t in line.split()[1:]]
        ids=[int(t[0])-1 for t in tokens];groups.setdefault(group,set()).update(ids)
        faces.append((group,ids,[int(t[1])-1 if len(t)>1 and t[1] else -1 for t in tokens]))
# Adult athletic morphs; core MPFB2 assets are CC0, not code.
for name,factor in [('african-male-young.target.gz',1.0),('universal-male-young-maxmuscle-averageweight.target.gz',.65)]:
    with gzip.open(data/'targets/macrodetails'/name,'rt') as fh:
        for line in fh:
            if not line.strip() or line.startswith('#'):continue
            i,x,y,z=line.split()[:4];verts[int(i)]+=factor*Vector((float(x),float(y),float(z)))
# OBJ decimeters, Y-up, +Z forward -> Blender meters, Z-up, -Y forward.
def cv(v):return Vector((v.x/10,-v.z/10,v.y/10))
verts=[cv(v) for v in verts]
body_ids=groups['body']; zmin=min(verts[i].z for i in body_ids); zmax=max(verts[i].z for i in body_ids)
offset=Vector((0,0,-zmin)); verts=[v+offset for v in verts]
height=zmax-zmin
rig=json.loads((data/'rigs/standard/rig.game_engine.json').read_text())
weights=json.loads((data/'rigs/standard/weights.game_engine.json').read_text())['weights']
def point(v):
    if v['strategy']=='CUBE' and v.get('cube_name') in groups:
        ids=groups[v['cube_name']];return sum((verts[i] for i in ids),Vector())/len(ids)
    if v['strategy']=='MEAN' and v.get('vertex_indices'):
        ids=v['vertex_indices'];return sum((verts[i] for i in ids),Vector())/len(ids)
    return Vector(v['default_position'])+offset
arm_data=bpy.data.armatures.new('ArenaAthleteSkeleton'); arm=bpy.data.objects.new('ArenaAthleteRig',arm_data)
bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name,b in rig.items():
    bone=arm_data.edit_bones.new(name);bone.head=point(b['head']);bone.tail=point(b['tail'])
    if (bone.tail-bone.head).length<.0001:bone.tail=bone.head+Vector((0,0,.02))
    bone.roll=b.get('roll',0);bone.use_deform=name!='Root'
for name,b in rig.items():
    if b.get('parent'):
        bone=arm_data.edit_bones[name];bone.parent=arm_data.edit_bones[b['parent']]
        bone.use_connect=False
bpy.ops.object.mode_set(mode='OBJECT')
def material(name,color,roughness=.6,metal=0):
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
    node=m.node_tree.nodes.get('Principled BSDF');node.inputs['Base Color'].default_value=(*color,1);node.inputs['Roughness'].default_value=roughness;node.inputs['Metallic'].default_value=metal
    return m
mats=[
 material('ArenaSkin',(.30,.13,.067),.53),
 material('ArenaKitTop',(.019,.34,.30),.73),
 material('ArenaKitLegs',(.025,.047,.071),.8),
 material('ArenaKitTrim',(.94,.73,.30),.66),
 material('ArenaHair',(.025,.019,.014),.87),
 material('ArenaEyeWhite',(.68,.65,.56),.31),
 material('ArenaEyeIris',(.055,.03,.015),.21),
 material('ArenaShoe',(.027,.037,.05),.75),
 material('ArenaSole',(.78,.80,.75),.77),
 material('ArenaLip',(.19,.06,.04),.64),
 material('ArenaGlove',(.025,.28,.22),.42),material('ArenaSkinHands',(.30,.13,.067),.53)]
selected=[f for f in faces if f[0] in ('body','helper-l-eye','helper-r-eye')]
# Preserve only clothed body and eyes. Exclude helper-genital, all joint and alternate clothes geometry.
used=sorted(set(i for _,ids,_ in selected for i in ids)); remap={i:k for k,i in enumerate(used)}
mesh=bpy.data.meshes.new('ClothedAthleteMesh')
mesh.from_pydata([verts[i] for i in used],[],[[remap[i] for i in ids] for _,ids,_ in selected]);mesh.update()
person=bpy.data.objects.new('ArenaAthleteBody',mesh);bpy.context.collection.objects.link(person)
for m in mats:mesh.materials.append(m)
uvlayer=mesh.uv_layers.new(name='UVMap')
for i,poly in enumerate(mesh.polygons):
    g,ids,uvs=selected[i];center=sum((verts[j] for j in ids),Vector())/len(ids);x,y,z=center
    # Long, opaque sports uniform. Footwear and trim are color regions on contiguous anatomy.
    if g!='body':
        eyeids=groups[g];eye=sum((verts[j] for j in eyeids),Vector())/len(eyeids)
        front=y<eye.y-.006 and abs(x-eye.x)<.009 and abs(z-eye.z)<.009
        idx=6 if front else 5
    elif z<.034:idx=8
    elif z<.13:idx=7
    elif z<height*.52:
        idx=3 if z>height*.49 else 2
    elif z<height*.815 and (abs(x)<.20 or (abs(x)<.27 and z>height*.70)):idx=1
    elif z>height*.94 and (y>-.09 or z>height*.975):idx=4
    else:idx=0
    poly.material_index=idx;poly.use_smooth=True
    for li,ui in zip(poly.loop_indices,uvs):
        if ui>=0:uvlayer.data[li].uv=uv[ui]
# Limit to four normalized influences for mobile skinning; validate every visible vertex.
byvertex={i:[] for i in used}
for name,ls in weights.items():
    if name not in rig:continue
    for i,w in ls:
        if i in byvertex and w>0:byvertex[i].append((name,w))
vgs={n:person.vertex_groups.new(name=n) for n in rig}
unweighted=[]
for i in used:
    ws=sorted(byvertex[i],key=lambda kv:-kv[1])[:4]
    if not ws:
        # eye helper geometry is rigidly attached to the head; no arbitrary body fallback.
        if i in groups['helper-l-eye'] or i in groups['helper-r-eye']:ws=[('head',1)]
        else:unweighted.append(i);continue
    total=sum(w for _,w in ws)
    for n,w in ws:vgs[n].add([remap[i]],w/total,'REPLACE')
if unweighted:raise RuntimeError(f'Unweighted visible body vertices: {len(unweighted)}')
person.parent=arm;modifier=person.modifiers.new('ArenaSkinning','ARMATURE');modifier.object=arm;modifier.use_deform_preserve_volume=True
# Decimate only when it preserves the skinning map; mobile budget and validation after reduction.
bpy.context.view_layer.objects.active=person
for o in bpy.context.selected_objects:o.select_set(False)
person.select_set(True)
dec=person.modifiers.new('MobileTriangleBudget','DECIMATE');dec.ratio=.55
bpy.ops.object.modifier_move_up(modifier=dec.name)
bpy.ops.object.modifier_apply(modifier=dec.name)
# Cut garment boundaries along geometric planes after decimation, so garment seams
# are actual clean mesh edges instead of randomly colored triangulated body faces.
bm=bmesh.new();bm.from_mesh(person.data)
for co,normal in [
    ((0,0,.10),(0,0,1)),((0,0,height*.495),(0,0,1)),((0,0,height*.52),(0,0,1)),
    ((0,0,height*.875),(0,0,1)),((0,0,height*.94),(0,0,1)),((0,0,height*.975),(0,0,1)),
    ((.34,0,0),(1,0,0)),((-.34,0,0),(1,0,0)),
    ((0,-.09,0),(0,1,0)),
    *((arm_data.bones['hand_'+side].head_local-.008*(arm_data.bones['hand_'+side].head_local-arm_data.bones['lowerarm_'+side].head_local).normalized(), (arm_data.bones['hand_'+side].head_local-arm_data.bones['lowerarm_'+side].head_local).normalized()) for side in ('l','r'))
]:
    bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=.00001,
        plane_co=Vector(co),plane_no=Vector(normal),clear_outer=False,clear_inner=False)
for face in bm.faces:
    if face.material_index in (5,6):continue
    center=face.calc_center_median();x,y,z=center
    side='l' if x>0 else 'r';wrist=arm_data.bones['hand_'+side].head_local;axis=(wrist-arm_data.bones['lowerarm_'+side].head_local).normalized()
    if abs(x)>.35 and height*.48<z<height*.83 and (center-wrist).dot(axis)>-.008:idx=11
    elif z<.10:idx=7
    elif z<height*.495:idx=2
    elif z<height*.52:idx=3
    elif z<height*.875 and abs(x)<.34:idx=1
    elif z>height*.94 and (y>-.09 or z>height*.975):idx=4
    else:idx=0
    face.material_index=idx;face.smooth=True
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.calc_center_median().z<.10],context='FACES')
bm.to_mesh(person.data);bm.free();person.data.update()
def normalize_skin(o):
    for v in o.data.vertices:
        ws=sorted([(g.group,g.weight) for g in v.groups if g.weight>0],key=lambda a:-a[1])[:4]
        if not ws:raise RuntimeError(f'No skin weights at {o.name}:{v.index}')
        total=sum(w for _,w in ws)
        for g in list(v.groups):o.vertex_groups[g.group].remove([v.index])
        for gi,w in ws:o.vertex_groups[gi].add([v.index],w/total,'REPLACE')
# Bare fingers are a separate skinned mesh; hide only inside boxing gloves, retain for Sprint.
bpy.context.view_layer.objects.active=person
for o in bpy.context.selected_objects:o.select_set(False)
person.select_set(True)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='DESELECT');bpy.ops.object.mode_set(mode='OBJECT')
for f in person.data.polygons:f.select=f.material_index==11
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.separate(type='SELECTED');bpy.ops.object.mode_set(mode='OBJECT')
bare=next((o for o in bpy.context.selected_objects if o!=person and o.type=='MESH'),None)
if bare is None:raise RuntimeError('Hand mesh separation failed')
bare.name='ArenaBareHands';normalize_skin(person);normalize_skin(bare)
# Original footgear built around the morphed foot bounding boxes, not painted toes.
def shoe(side):
    bone=arm_data.bones['foot_'+side];sign=1 if side=='l' else -1
    pts=[verts[i] for i in body_ids if verts[i].x*sign>0 and verts[i].z<.115]
    minx=min(v.x for v in pts);maxx=max(v.x for v in pts);center=(minx+maxx)/2
    miny=min(v.y for v in pts);maxy=max(v.y for v in pts)
    width=(maxx-minx)/2+.022
    rings=[(maxy+.025,.65,.11),(maxy-.01,.98,.14),(maxy-.06,1,.13),((miny+maxy)/2,1.08,.105),(miny+.035,1.03,.08),(miny-.022,.75,.05),(miny-.034,.16,.015)]
    v=[];f=[];n=16
    for y,w,h in rings:
        for i in range(n):
            a=2*math.pi*i/n;v.append((center+math.cos(a)*width*w,y,.005+max(0,math.sin(a))*h))
    for r in range(len(rings)-1):
        for i in range(n):j=(i+1)%n;f.append((r*n+i,r*n+j,(r+1)*n+j,(r+1)*n+i))
    f.append(tuple(range(n-1,-1,-1)));f.append(tuple((len(rings)-1)*n+i for i in range(n)))
    me=bpy.data.meshes.new('ArenaShoeMesh_'+side);me.from_pydata(v,[],f);me.update()
    ob=bpy.data.objects.new('ArenaTrainer_'+side,me);bpy.context.collection.objects.link(ob)
    me.materials.append(mats[7]);me.materials.append(mats[8]);me.materials.append(mats[3])
    for poly in me.polygons:
        poly.use_smooth=True;poly.material_index=1 if sum(me.vertices[i].co.z for i in poly.vertices)/len(poly.vertices)<.013 else (2 if poly.index//n in (2,3) and poly.index%n in (1,2,13,14) else 0)
    vg=ob.vertex_groups.new(name='foot_'+side);vg.add(list(range(len(v))),1,'REPLACE');ob.parent=arm
    mod=ob.modifiers.new('ShoeSkinning','ARMATURE');mod.object=arm
    return ob
shoes=[shoe('l'),shoe('r')]
# Original glove geometry, separate skinned meshes that Unity hides for sprint.
def glove(side):
    hand=arm_data.bones['hand_'+side];head=hand.head_local.copy();tail=hand.tail_local.copy()
    axis=(tail-head).normalized();lateral=axis.cross(Vector((0,0,1))).normalized();other=lateral.cross(axis).normalized()
    if lateral.length<.01:lateral=Vector((1,0,0));other=lateral.cross(axis).normalized()
    # Cuff, palm, padded knuckles and rounded tip. Fit over anatomically modeled hands.
    rings=[(-.055,.061,.053),(.005,.075,.065),(.050,.087,.075),(.102,.094,.078),(.152,.081,.068),(.188,.042,.04),(.198,.008,.008)]
    v=[];f=[];n=16
    for along,w,d in rings:
        for i in range(n):
            a=2*math.pi*i/n;v.append(head+axis*along+lateral*(math.cos(a)*w)+other*(math.sin(a)*d))
    for r in range(len(rings)-1):
        for i in range(n):j=(i+1)%n;f.append((r*n+i,r*n+j,(r+1)*n+j,(r+1)*n+i))
    f.append(tuple(range(n-1,-1,-1)));f.append(tuple((len(rings)-1)*n+i for i in range(n)))
    me=bpy.data.meshes.new('ArenaGloveMesh_'+side);me.from_pydata(v,[],f);me.update();o=bpy.data.objects.new('ArenaBoxingGlove_'+side,me);bpy.context.collection.objects.link(o)
    me.materials.append(mats[10]);me.materials.append(mats[3])
    for poly in me.polygons:poly.use_smooth=True;poly.material_index=1 if poly.index<n else 0
    vg=o.vertex_groups.new(name='hand_'+side);vg.add(list(range(len(v))),1,'REPLACE');o.parent=arm
    mod=o.modifiers.new('GloveSkinning','ARMATURE');mod.object=arm
    return o
gloves=[glove('l'),glove('r')]
# Export rest pose rig. All objects have world-aligned transforms and body bottom at zero.
for o in bpy.context.selected_objects:o.select_set(False)
arm.select_set(True);person.select_set(True);bare.select_set(True)
for o in gloves+shoes:o.select_set(True)
bpy.context.view_layer.objects.active=arm
bpy.ops.export_scene.fbx(filepath=str(out),use_selection=True,object_types={'ARMATURE','MESH'},add_leaf_bones=False,bake_anim=False,axis_forward='-Z',axis_up='Y',apply_unit_scale=True,mesh_smooth_type='FACE')
bare.hide_render=True
# Evidence on the actual model, not Unity. Aim limbs for plausible guard pose rather than blockout.
def aim(name, direction):
    pb=arm.pose.bones[name];current=(pb.tail-pb.head).normalized();goal=Vector(direction).normalized()
    q=current.rotation_difference(goal);m=pb.matrix.copy();m=q.to_matrix().to_4x4()@m;m.translation=pb.head.copy();pb.matrix=m;bpy.context.view_layer.update()
aim('upperarm_l',(.15,-.45,-.75));aim('lowerarm_l',(-.15,-.35,.8))
aim('upperarm_r',(-.13,-.45,-.75));aim('lowerarm_r',(.15,-.35,.8))
aim('thigh_l',(.10,-.09,-1));aim('calf_l',(0,.17,-1))
aim('thigh_r',(-.10,.08,-1));aim('calf_r',(0,.08,-1))
# Render proof. Original stage lighting; no external textures.
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.015));floor=bpy.context.object;floor.data.materials.append(material('PreviewFloor',(.055,.09,.13),.8))
def aim_obj(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
for pos,power,size,col in [((2,-3,4),450,3,(1,.88,.72)),((-2,-1,2.5),250,2,(.65,.8,1)),((0,2,3.5),450,2,(.4,.9,1))]:
    bpy.ops.object.light_add(type='AREA',location=pos);o=bpy.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.data.color=col;aim_obj(o,(0,0,height*.55))
bpy.ops.object.camera_add(location=(2.5,-5.3,2.35));cam=bpy.context.object;aim_obj(cam,(0,0,height*.51));cam.data.type='ORTHO';cam.data.ortho_scale=2.35
scene=bpy.context.scene;scene.camera=cam;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=32;scene.cycles.use_denoising=False;scene.render.resolution_x=640;scene.render.resolution_y=760;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.filepath=str(out.with_suffix('.preview.png'))
scene.world.color=(.045,.045,.045)
bpy.ops.render.render(write_still=True)
# Second proof: sprint mid-stride pose; hide gloves, expose the actual weighted hands.
bare.hide_render=False
for o in gloves:o.hide_render=True
for pb in arm.pose.bones:pb.matrix_basis.identity()
bpy.context.view_layer.update()
aim('thigh_l',(.05,-.68,-.75));aim('calf_l',(0,.56,-.83));aim('thigh_r',(-.05,.55,-.85));aim('calf_r',(0,.92,-.38))
aim('upperarm_l',(.12,.44,-.86));aim('lowerarm_l',(.03,-.70,.72));aim('upperarm_r',(-.12,-.68,-.70));aim('lowerarm_r',(-.03,-.40,.91))
arm.location.z=.05;cam.location=(3.4,-4.5,2.0);aim_obj(cam,(0,0,height*.50))
scene.render.filepath=str(out.with_suffix('.sprint.png'));bpy.ops.render.render(write_still=True)
metric={'source':'MPFB2 CC0 core graphics, pinned in documentation','height_m':height,'bones':len(arm_data.bones),'body_vertices':sum(len(o.data.vertices) for o in [person,bare]),'body_triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in [person,bare]),'accessory_triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in gloves+shoes),'max_influences':max(len(v.groups) for o in [person,bare] for v in o.data.vertices),'unweighted':0}
out.with_suffix('.metrics.json').write_text(json.dumps(metric,indent=2));print(metric)
