import { MESSAGE_DEFAULT_FILE_BYTES,MESSAGE_HARD_FILE_BYTES,messageExtension, validMessageFilename } from '../src/lib/messaging'
import { Rejected } from './sanitize'

export function messageFileLimit(mb:unknown){const n=Number(mb);return Number.isFinite(n)&&n>=1?Math.min(MESSAGE_HARD_FILE_BYTES,Math.floor(n*1024*1024)):MESSAGE_DEFAULT_FILE_BYTES}
const mimes:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',pdf:'application/pdf',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',opus:'audio/ogg',webm:'audio/webm',m4a:'audio/mp4',aac:'audio/aac',flac:'audio/flac',txt:'text/plain',csv:'text/csv',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',zip:'application/zip',rar:'application/vnd.rar','7z':'application/x-7z-compressed'}
export function validateMessageFile(name:unknown,data:Buffer,max:number){
 if(!validMessageFilename(name)||!data.length||data.length>max)throw new Rejected('Unsupported file format, name or size.')
 if(data.subarray(0,2).toString()==='MZ'||data.subarray(0,4).equals(Buffer.from([0x7f,0x45,0x4c,0x46])))throw new Rejected('Executable files are not accepted.')
 const ext=messageExtension(name),prefix=data.subarray(0,32),ascii=prefix.toString('latin1'),starts=(bytes:number[])=>prefix.subarray(0,bytes.length).equals(Buffer.from(bytes))
 const check:Record<string,boolean>={png:starts([137,80,78,71,13,10,26,10]),jpg:starts([255,216,255]),jpeg:starts([255,216,255]),gif:/^GIF8[79]a/.test(ascii),webp:ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP',pdf:ascii.startsWith('%PDF-'),webm:starts([0x1a,0x45,0xdf,0xa3]),ogg:ascii.startsWith('OggS'),opus:ascii.startsWith('OggS'),wav:ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WAVE',mp3:ascii.startsWith('ID3')||starts([0xff])&&(prefix[1]&0xe0)===0xe0,m4a:ascii.slice(4,8)==='ftyp',aac:starts([0xff])&&(prefix[1]&0xf0)===0xf0,flac:ascii.startsWith('fLaC')}
 if(ext in check&&!check[ext])throw new Rejected('The file content does not match its format.')
 return mimes[ext]??'application/octet-stream'
}
export const messageInlineMime=(mime:string)=>['image/png','image/jpeg','image/gif','image/webp','audio/mpeg','audio/wav','audio/ogg','audio/webm','audio/mp4','audio/aac','audio/flac'].includes(mime)
