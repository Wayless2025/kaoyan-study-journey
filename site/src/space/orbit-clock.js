// The observation clock and the accelerated heliocentric clock are separate.
// Pause freezes an absolute ephemeris instant. Live mode releases it.
export const orbitRate=7;

export function createOrbitClock() {
  let override=null, instant=null;
  return {
    tick(current,dt,enabled,reduced) {
      const playing=enabled && (override===null ? !reduced : override==='play');
      if(playing)instant=(instant ?? current)+dt*orbitRate;
      return {playing,day:instant ?? current,simulated:instant!==null};
    },
    play(value,current) {
      override=value?'play':'pause';
      instant??=current;
    },
    live(){override='live';instant=null;},
    leave(){instant=null;},
    motionChanged(){override=null;instant=null;},
  };
}
