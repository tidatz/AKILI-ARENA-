from pathlib import Path
d=Path(__file__).parent
s=(d/'route.html').read_text()
for key,name in [('CAR','car.txt'),('DRIVE','drive.js'),('COAST','coast.js')]:
 s=s.replace('@@'+key+'@@',(d/name).read_text())
(d/'Pwani.html').write_text(s)
