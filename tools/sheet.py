import sys; from PIL import Image
o,c,*n=sys.argv[1:];c=int(c);im=[Image.open(f'shots/{k}.png').convert('RGB') for k in n];W=1920//c;H=W*im[0].height//im[0].width;r=-(-len(n)//c);s=Image.new('RGB',(W*c,H*r))
for i,k in enumerate(im): s.paste(k.resize((W,H)),((i%c)*W,(i//c)*H))
s.save(f'shots/{o}.png')
