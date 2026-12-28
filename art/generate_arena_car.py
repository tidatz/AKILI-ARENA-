"""Original mobile-optimized sports prototype shell, generated without external assets.
Run: blender -b -t 4 --python art/generate_arena_car.py -- <project-root>
Blender axis: X lateral, Y forward, Z up. FBX exported for Unity Y-up.
"""
import bpy, math, sys, pathlib
from mathutils import Vector
root=pathlib.Path(sys.argv[sys.argv.index('--')+1]).resolve()
out=root/'Unity/Assets/Resources/ArenaCarShell.fbx'
out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
def mat(name,rgb,metal=0.0,rough=.4):
    m=bpy.data.materials.new(name);m.diffuse_color=(*rgb,1);m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value=(*rgb,1);b.inputs['Metallic'].default_value=metal;b.inputs['Roughness'].default_value=rough
    return m
paint=mat('ArenaPaint',(0.025,.36,.29),.62,.22)
glass=mat('ArenaGlass',(.022,.05,.075),.55,.14)
carbon=mat('ArenaCarbon',(.025,.027,.031),.28,.38)
aluminum=mat('ArenaAlloy',(.46,.53,.56),.8,.26)
headlight=mat('ArenaHeadlight',(.72,.87,1),.15,.18)
tail=mat('ArenaTailLED',(.88,.025,.015),.22,.22)
black=mat('ArenaRubber',(.012,.015,.019),.08,.72)
def mesh(name,verts,faces,material,smooth=True):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(material)
    if smooth:
        for p in o.data.polygons:p.use_smooth=True
    return o
def loft(name,rows,material,n=32):
    verts=[];faces=[]
    # Linear interpolation of carefully spaced cross sections; rounded body generated with
    # Catmull-Rom interpolation for a continuous, original silhouette.
    sections=[]
    for i in range(len(rows)-1):
        a=rows[max(0,i-1)];b=rows[i];c=rows[i+1];d=rows[min(len(rows)-1,i+2)]
        for k in range(3):
            t=k/3
            sections.append(tuple(.5*((2*b[j])+(-a[j]+c[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(-a[j]+3*b[j]-3*c[j]+d[j])*t*t*t) for j in range(4)))
    sections.append(rows[-1])
    for y,w,bottom,top in sections:
        for j in range(n):
            a=2*math.pi*j/n
            # broad body shoulders, tapered lower rocker.
            xx=math.cos(a)*w*(.93+.07*max(0,math.sin(a)))
            zz=bottom+(top-bottom)*(.5+.5*math.sin(a))
            verts.append((xx,y,zz))
    for i in range(len(sections)-1):
        for j in range(n):
            a=i*n+j;b=i*n+(j+1)%n;c=(i+1)*n+(j+1)%n;d=(i+1)*n+j
            faces.append((a,d,c,b))
    faces.extend([tuple(range(n)),tuple(reversed(range((len(sections)-1)*n,len(sections)*n)))])
    return mesh(name,verts,faces,material)
def cube(name,loc,scale,material,bevel=.04,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=bpy.context.object;o.name=name;o.dimensions=scale;o.rotation_euler=rot
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(material)
    if bevel:
        m=o.modifiers.new('Rounded edges','BEVEL');m.width=bevel;m.segments=2;m.limit_method='ANGLE'
        m=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o
def ellipsoid(name,loc,scale,material,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12,location=loc)
    o=bpy.context.object;o.name=name;o.scale=scale;o.rotation_euler=rot;o.data.materials.append(material)
    for p in o.data.polygons:p.use_smooth=True
    return o
body=loft('AA_01_SculptedShell',[
 (-1.87,.45,.28,.57),(-1.79,.68,.23,.69),(-1.60,.86,.19,.83),(-1.08,.94,.18,.89),
 (-.65,.86,.17,.85),(-.23,.81,.17,.80),(.25,.81,.17,.79),(.66,.87,.18,.76),
 (1.08,.92,.19,.70),(1.49,.84,.21,.59),(1.72,.67,.24,.49),(1.86,.44,.28,.40)],paint)
# Recalculate orientation and cut four wheel wells. 
bpy.context.view_layer.objects.active=body;body.select_set(True)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
for side in (-1,1):
    for y in (-1.08,1.08):
        bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=.395,depth=.68,location=(side*.94,y,.34),rotation=(0,math.pi/2,0))
        cut=bpy.context.object
        bpy.context.view_layer.objects.active=body
        mod=body.modifiers.new('Wheel well','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut
        bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
cab=loft('AA_02_GlassCanopy',[(-1.33,.37,.69,.74),(-1.07,.54,.73,.94),(-.68,.63,.73,1.16),(-.37,.62,.74,1.29),(.05,.61,.74,1.27),(.45,.58,.70,1.06),(.79,.53,.65,.77)],glass)
# Continuous panoramic canopy; no intersecting cosmetic roof mesh.
for side in (-1,1):
    cube('Rocker_'+str(side),(side*.80,0,.22),(.13,1.29,.14),carbon,.035)
    cube('TailLight_'+str(side),(side*.50,-1.72,.57),(.46,.08,.105),tail,.025)
    ellipsoid('HeadlightHousing_'+str(side),(side*.53,1.54,.485),(.245,.155,.060),carbon,(0,0,side*.16))
    ellipsoid('LightStrip_'+str(side),(side*.53,1.56,.546),(.216,.13,.028),headlight,(0,0,side*.16))
    cube('BrakeVent_'+str(side),(side*.56,1.62,.33),(.38,.19,.13),carbon,.035)
    cube('SideIntake_'+str(side),(side*.775,-.37,.55),(.055,.44,.18),carbon,.025)
    cube('MirrorStem_'+str(side),(side*.73,.31,.86),(.21,.07,.06),carbon,.025)
    ellipsoid('Mirror_'+str(side),(side*.89,.29,.88),(.15,.11,.063),paint)
    cube('WingStrut_'+str(side),(side*.52,-1.63,.77),(.075,.20,.35),carbon,.02)
    for j in range(4):cube('RearDiffuserFin_'+str(side)+'_'+str(j),(side*(.15+.16*j),-1.59,.24),(.028,.44,.14),carbon,.008)
cube('FrontSplitter',(0,1.49,.20),(1.55,.62,.07),carbon,.03)
cube('CentralIntake',(0,1.7,.33),(.62,.17,.13),carbon,.025)
for j in range(5):cube('Grille_'+str(j),(-.24+.12*j,1.78,.33),(.025,.08,.10),aluminum,.006)
cube('RearWing',(0,-1.65,1.00),(1.62,.40,.085),carbon,.035)
cube('RearDiffuser',(0,-1.61,.23),(1.56,.44,.095),carbon,.035)
cube('CenterBrakeLight',(0,-1.77,.52),(.28,.043,.055),tail,.012)
# Additional accent pinstripe is bodywork, not a copied badge.
cube('FrontAccent',(0,1.78,.42),(.22,.04,.034),aluminum,.01)
# Export shell; native wheels retain their turning animation inside the game.
shells=[o for o in bpy.context.scene.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in shells:o.select_set(True)
bpy.context.view_layer.objects.active=body
bpy.ops.export_scene.fbx(filepath=str(out),use_selection=True,object_types={'MESH'},axis_forward='-Z',axis_up='Y',apply_unit_scale=True,bake_space_transform=False,add_leaf_bones=False,use_mesh_modifiers=True,path_mode='AUTO')
print('AKILI ARENA export',out, 'objects',len(shells),'base polygons',sum(len(o.data.polygons) for o in shells),flush=True)
# Optional independent authoring preview. Wheels only for visual inspection;
# not included in FBX. Headless renderer output is not a screenshot of Unity gameplay.
for side in (-1,1):
    for y in (-1.08,1.08):
        bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=.35,depth=.36,location=(side*.83,y,.34),rotation=(0,math.pi/2,0))
        o=bpy.context.object;o.name='Preview tire';o.data.materials.append(black);m=o.modifiers.new('Tread shoulder','BEVEL');m.width=.045;m.segments=3
        bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=.23,depth=.045,location=(side*1.015,y,.34),rotation=(0,math.pi/2,0))
        o=bpy.context.object;o.data.materials.append(aluminum)
        for j in range(5):
            a=2*math.pi*j/5
            cube('Preview rim spoke',(side*1.04,y+.12*math.cos(a),.34+.12*math.sin(a)),(.025,.22,.032),carbon,.008,(a,0,0))
ground=mat('Studio',(.06,.08,.095),.12,.54)
cube('Studio floor',(0,0,-.04),(200,200,.08),ground,0)
scene=bpy.context.scene
scene.world.color=(.25,.25,.25)
def light(name,loc,power,size,color):
    bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name=name;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.data.color=color;o.rotation_euler=(Vector((0,0,.5))-o.location).to_track_quat('-Z','Y').to_euler()
light('Key softbox',(4,3,6),1500,5,(.87,.95,1))
light('Fill softbox',(-4,4,3),950,4,(1,.83,.64))
light('Rim softbox',(0,-5,5),1600,3,(.62,.82,1))
bpy.ops.object.camera_add(location=(5.2,6.1,3.3));camera=bpy.context.object;camera.rotation_euler=(Vector((0,0,.55))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.lens=44;scene.camera=camera
scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=False;scene.render.resolution_x=960;scene.render.resolution_y=680;scene.render.resolution_percentage=100
preview=root.parent/'release'/'AA-original-vehicle-preview.png';preview.parent.mkdir(exist_ok=True)
scene.render.filepath=str(preview);bpy.ops.render.render(write_still=True)
