// Original 52×52 sprite. Letters stand for MARD swatches, dots are transparent.
function kitten(palette) {
  const legend = {k:'G8',s:'G13',w:'H2',c:'H12',d:'G1',t:'G3',a:'A13',o:'A6',r:'A10',
    p:'F14',b:'F12',y:'A5',l:'B13',g:'B17',v:'B11',f:'A14',h:'A11'};
  const pixels = Array(52 * 52).fill(-1);
  const id = Object.fromEntries(Object.entries(legend).map(([key,code])=>[key,palette.findIndex(p=>p.code===code)]));
  function span(x,y,end,color) {pixels.fill(id[color],y*52+x,y*52+end+1)}
  function stamp(x,y,rows,flip=false) {
    rows.forEach((row,j)=>[...row].forEach((l,i)=>{
      if(l!=='.') pixels[(y+j)*52+x+(flip?-i:i)] = id[l]
    }))
  }
  function oval(cx,y,half,edge,mid,thickness=1){
    half.forEach((r,i)=>{
      span(cx-r,y+i,cx+r,edge)
      if(i&&i<half.length-1&&r>=thickness) span(cx-r+thickness,y+i,cx+r-thickness,mid)
    })
  }
  // Curled tail
  stamp(34,25,[
    '.........kkkk','........khaook','.......khaaaork','.......kaaaoork','.......koorrrrk',
    '.......krrrroak','.......kroaaaak','.......kaaaaook','......khaaaoork','.....khaaaoorrk',
    '....khaaarrrok','...khaaarrrook','..khaaarrrook','..kaaaarrook','..kaaaaaoook',
    '..kaaaaaook','..kooooook','..krrrrkk','...kkkk'
  ])
  oval(23,24,[8,10,11,12,13,13,14,14,14,14,15,15,15,15,15,15,15,14,14,13,12,11,10,9,7],'k','o')
  oval(23,31,[6,8,9,10,10,11,11,11,11,11,11,11,11,10,10,9,7],'d','c')
  for(const left of [true,false]){
    const side=(x,y,rows)=>stamp(left?x:46-x,y,rows,!left)
    side(8,37,['.krrroo','.korrro','.kaaaoo','.kaaaao','..kaaao'])
    side(9,40,['...kkkkkk','..kwwwwwck','.kwwwwwwwck','kwwwwwwwwck','kwwwwwwwwck','kwdwwdwwwck','kcdccdcccdk','.kdddddddk','..kkkkkkk'])
  }
  // Ears and ginger coat
  for (const flip of [false,true]){
    stamp(flip?38:8,5,[
      '..kkkk','.khaaakk','khaaaaoakk','khaaaaaaaok','kaassaaaaaok','kaspptaaaaaok',
      'kasppptaaaaaok','kospppptaaaaaok','korpppptaaaaaaok','korppptaaaaaaaok','korpptaaaaaaaaok',
      'korrtaaaaaaaaaok','korraaaaaaaaook'
    ],flip)
  }
  const head=[4,7,10,12,13,14,15,15,16,16,17,17,18,18,18,18,18,18,17,17,16,15,14,12,10,7]
  head.forEach((r,i)=>{
    let y=i+9;
    if(i<6){
      if(i===0)span(23-r,y,23+r,'k')
      else span(23-r,y,23+r,i===1?'h':'a')
      return
    }
    let x=23-r
    span(x,y,46-x,'k')
    span(x+1,y,45-x,i<14?'o':i<20?'c':'d')
    if(i<14)span(x+2,y,44-x,'a')
    const blaze = [1,2,3,4,5,6,7,10,14,16,16,16,15,15,13,11,8][i-7]
    if(blaze)span(23-blaze,y,23+blaze,i<20?'w':'c')
  })
  stamp(17,10,['.rr..rrr..rr','.rr..rrr..rr','..rr.rrr.rr','..rr..r..rr','...r..r..r'])
  for (const flip of [false,true]){
    const side=(x,y,rows)=>stamp(flip?46-x:x,y,rows,flip)
    side(7,18,['.rrr','..rrr','...rr'])
    side(6,21,['rrr','orrr'])
    side(12,19,['..kkk','.kkkkk','kkwwkk','kkwwkk','kkkkkk','kksksk','.kkkk'])
    side(9,25,['.pppp','pppppp','.pppp'])
    side(3,24,['kkk','...kkk','......','..kkk','kk'])
  }
  stamp(20,24,['..kkk','...k','k..k..k','.kkbkk','..kpk','...k'])
  // Mandarin orange and leaves
  oval(23,33,[3,5,6,7,7,8,8,8,8,7,7,6,5,3],'k','r')
  ;[3,5,6,6,6,6,6,5,4,2].forEach((r,i)=>span(22-r,34+i,22+r,'o'))
  stamp(18,35,['..hh','.hh','h','h'])
  stamp(22,41,['....r','.r...','...r.'])
  stamp(19,29,['........kkkk','......kklllk','..kk.kllllgk','..kvkllgggk','...kvgggkk','....kkkk'])
  for(const flip of [false,true]){
    stamp(flip?36:10,33,['..kkkkk','.kwwwwwk','kwwwwwwwk','kwwwwwwdk','kwwwwwwck','kcccdccdk','.kdddddk','..kkkkk'],flip)
  }
  const star=['..r','..y','.yyy','rywyr','.yyy','..y','..r']
  stamp(43,15,star)
  stamp(2,32,star)
  stamp(26,2,['.r','.y','yyy','.y'])
  stamp(2,10,['.y','yhy','.y'])
  stamp(42,44,['.y','yhy','.y'])
  stamp(41,5,['.bb..bb','bppbbppb','bpwppppb','bpppppbb','.bpppbb','..bpbb','...bb'])
  stamp(3,43,['.b.b','bpppb','bpppb','.bpb','..b'])
  return pixels
}
