import sharp from "sharp";

export async function gpsJpeg() {
 const jpeg=await sharp({create:{width:3,height:2,channels:3,background:{r:200,g:100,b:50}}}).jpeg().toBuffer();
 const tiff=Buffer.alloc(128);
 tiff.write("II");tiff.writeUInt16LE(42,2);tiff.writeUInt32LE(8,4);
 tiff.writeUInt16LE(1,8);tiff.writeUInt16LE(0x8825,10);tiff.writeUInt16LE(4,12);tiff.writeUInt32LE(1,14);tiff.writeUInt32LE(26,18);
 tiff.writeUInt16LE(4,26);
 for(const [i,tag,kind,count,value] of [[0,1,2,2,78],[1,2,5,3,80],[2,3,2,2,69],[3,4,5,3,104]]){
  const offset=28+i*12;tiff.writeUInt16LE(tag,offset);tiff.writeUInt16LE(kind,offset+2);tiff.writeUInt32LE(count,offset+4);tiff.writeUInt32LE(value,offset+8);
 }
 for(const [offset,values] of [[80,[51,30,0]],[104,[0,7,0]]] as const)values.forEach((n,i)=>{tiff.writeUInt32LE(n,offset+i*8);tiff.writeUInt32LE(1,offset+i*8+4);});
 const payload=Buffer.concat([Buffer.from("Exif\0\0"),tiff]);const marker=Buffer.alloc(4);marker.writeUInt16BE(0xffe1);marker.writeUInt16BE(payload.length+2,2);
 return Buffer.concat([jpeg.subarray(0,2),marker,payload,jpeg.subarray(2)]);
}
