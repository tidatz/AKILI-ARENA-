"""Run Blender headless from project root. Derive compact render geometry from our own FBX."""
import bpy,math,base64,struct,zlib
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(Path("Unity/Assets/Resources/ArenaCarShell.fbx").resolve()))
items=[o for o in bpy.context.scene.objects if o.type=='MESH']
print('bounds',[(o.name,tuple(round(x,2) for x in o.location),tuple(round(x,2) for x in o.dimensions)) for o in items if o.name.startswith(('AA','TailLight','LightStrip'))])
print([m.name for m in bpy.data.materials])
names=['ArenaPaint','ArenaGlass','ArenaAlloy','ArenaCarbon','ArenaTailLED','ArenaHeadlight','Rubber']
def wheel(name,x,y,r,w,coat):
 bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=r,depth=w,location=(x,y,.35),rotation=(0,math.pi/2,0))
 o=bpy.context.object
 o.data.materials.append(bpy.data.materials.get(coat) or bpy.data.materials.new(coat))
 mod=o.modifiers.new('Edge','BEVEL');mod.width=min(w*.35,.034);mod.segments=2
 bpy.ops.object.modifier_apply(modifier=mod.name)
 items.append(o)
for side in [-1,1]:
 for y in [-1.08,1.08]:
  wheel('tire',side*.83,y,.35,.35,'Rubber')
  wheel('rim',side*1.008,y,.23,.018,'ArenaAlloy')
  wheel('inset',side*1.018,y,.19,.014,'ArenaCarbon')
  wheel('hub',side*1.025,y,.06,.014,'ArenaAlloy')
data=bytearray()
for o in items:
 mesh=o.data;mesh.calc_loop_triangles()
 mat=names.index(o.data.materials[0].name)
 for tri in mesh.loop_triangles:
  for i in tri.loops:
   v=mesh.vertices[mesh.loops[i].vertex_index]
   pos=o.matrix_world@v.co
   n=(o.matrix_world.to_3x3().inverted().transposed()@mesh.corner_normals[i].vector).normalized()
   data.extend(struct.pack('<hhhbbbB',*[round(t*10000) for t in pos],*[round(t*126) for t in n],mat))
Path('playtest/car.txt').write_text(base64.b64encode(data).decode())
print('triangles',len(data)//30)
