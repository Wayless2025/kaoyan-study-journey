// The renderer has a single full-quality path. Frame timings are diagnostics
// only. A slow frame must never affect sampling, geometry or resolution.
export function nativeRatio(dpr,width,height,[maxWidth,maxHeight]) {
  return Math.min(dpr || 1,maxWidth/width,maxHeight/height);
}

export function frameMetrics() {
  const samples=new Float64Array(180);
  let count=0;
  return {
    record(milliseconds) {
      if(milliseconds>1 && milliseconds<1000)samples[count++%samples.length]=milliseconds;
    },
    report() {
      const sorted=samples.slice(0,Math.min(count,samples.length)).sort();
      const mean=sorted.reduce((a,b)=>a+b,0)/(sorted.length || 1);
      return {count:sorted.length,fps:mean ? 1000/mean : 0,median:sorted[Math.floor(sorted.length*.5)],
        p95:sorted[Math.floor(sorted.length*.95)]};
    },
  };
}
