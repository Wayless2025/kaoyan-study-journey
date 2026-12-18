const canvas=new OffscreenCanvas(1,1);
const context=canvas.getContext('webgl2',{powerPreference:'high-performance',antialias:true,alpha:false});
if(context)context.getParameter(context.MAX_TEXTURE_SIZE);
self.postMessage(Boolean(context));
