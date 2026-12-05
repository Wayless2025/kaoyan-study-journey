export class Quality {
  constructor(resize, onQuality, software) {
    this.resize = resize;
    this.onQuality = onQuality;
    this.mode = 'auto';
    this.software = software;
    this.softwareRatio=.48;
    this.tier = this.automaticTier();
    this.window = [];
    this.total = [];
  }

  automaticTier() {
    if (this.software || navigator.connection?.saveData) return 0;
    return window.matchMedia('(max-width: 700px)').matches ? 1 : 2;
  }

  setMode(mode) {
    this.mode = mode;
    this.softwareRatio=.48;
    this.tier = mode === 'low' ? 0 : mode === 'high' ? 2 : this.automaticTier();
    this.window.length = 0;
    this.resize();
    this.onQuality(this.mode,this.tier);
  }

  ratio() {
    return Math.min(window.devicePixelRatio || 1, [this.software ? this.softwareRatio : .75,1.2,1.65][this.tier]);
  }

  record(milliseconds, active) {
    if (milliseconds<=1 || milliseconds>=1000) return;
    this.total.push(milliseconds);
    if (this.total.length>360) this.total.shift();
    if (!active || this.mode!=='auto' || (!this.tier && (!this.software || this.softwareRatio<=.34))) return;
    this.window.push(milliseconds);
    if (this.window.length<35) return;
    const mean = this.window.reduce((sum,value)=>sum+value,0) / this.window.length;
    this.window.length = 0;
    if (this.tier && mean>28) this.tier--;
    else if(!this.tier && this.software && mean>23) this.softwareRatio=this.softwareRatio>.40 ? .40 : .34;
    else return;
    this.resize();
    this.onQuality(this.mode,this.tier);
  }

  report() {
    const samples = this.total.slice(-180).sort((a,b)=>a-b);
    const mean = samples.reduce((a,b)=>a+b,0) / (samples.length || 1);
    return { count:samples.length, fps:mean ? 1000/mean : 0, median:samples[Math.floor(samples.length*.5)],
      p95:samples[Math.floor(samples.length*.95)], tier:this.tier, mode:this.mode, pixelRatio:this.ratio() };
  }
}
