import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Glass, SegmentedControl, Toolbar, ToolbarTitle } from 'glisse';
import { Cube } from './cube.js';
import { backdrops as all, isDark, palette, plates } from './plates.js';
import { Stage } from './stage.js';

const backdrops = all.map(b => ({ ...b, dark: isDark(b) }));
const Icon = ({ children }) => <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const icons = {
  backdrop: <Icon><circle cx="10" cy="10" r="7" /><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor" /></Icon>,
  info: <Icon><circle cx="10" cy="10" r="7" /><path d="M9 9.2h1.2v4M8.8 13.3h2.8" /><circle cx="10" cy="6.6" r=".5" fill="currentColor" /></Icon>,
  camera: <Icon><path d="M3 7.2c0-.8.6-1.4 1.4-1.4h1.8L7.4 4h5.2l1.2 1.8h1.8c.8 0 1.4.6 1.4 1.4v7c0 .8-.6 1.4-1.4 1.4H4.4c-.8 0-1.4-.6-1.4-1.4z" /><circle cx="10" cy="10.5" r="2.8" /></Icon>,
  home: <Icon><path d="m3.500 9.500 6.500-5.700 6.500 5.700M5.300 8.300V16h9.400V8.300M8.500 16v-4h3v4" /></Icon>,
};

function App({ poster }) {
  const canvas = useRef(null), face = useRef(null), stage = useRef(null), cube = useRef(null), root = useRef(null);
  const [plate, setPlate] = useState(plates[0]), [size, setSize] = useState(null), [backdrop, setBackdrop] = useState(backdrops[0]), [panel, setPanel] = useState(null);

  useEffect(() => {
    const s = stage.current = new Stage(canvas.current);
    cube.current = new Cube(face.current, { onPick: d => s.look(d), onDrag: (x, y) => s.orbit(x, y) });
    s.onCamera = view => cube.current.update(view);
    return () => { s.onCamera = () => {}; };
  }, []);
  useEffect(() => { stage.current.setBackdrop(backdrop); cube.current.setBackdrop(backdrop); }, [backdrop]);
  useEffect(() => {
    stage.current.show(plate.id).then(m => {
      if (!m) return;
      setSize(m.size.map(Math.round));
      if (poster.classList.contains('live')) return;
      // Снимок уступает место сцене, когда первый кадр уже нарисован.
      requestAnimationFrame(() => requestAnimationFrame(() => poster.classList.add('live')));
      setTimeout(() => plates.slice(1).forEach(p => stage.current.model(p.id).catch(() => {})), 2500);
    }).catch(e => console.warn('Printlook viewer:', e));
  }, [plate]);
  useEffect(() => {
    if (!panel) return;
    const close = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest('.panel, .bar')) setPanel(null); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [panel]);

  const toggle = name => () => setPanel(p => p === name ? null : name);
  const save = () => canvas.current.toBlob(blob => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = plate.name + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const bounds = on => () => { stage.current.showsBounds = on; stage.current.wake(); };

  return (
    <div className="stage" data-theme={backdrop.dark ? 'dark' : 'light'} ref={root}>
      <canvas className="scene" ref={canvas} data-glisse-backdrop="" tabIndex={0} role="img" aria-label={`3D model: ${plate.name}. Drag or use the arrow keys to rotate, plus and minus to zoom, Space to pause.`} />
      <div className="lights" aria-hidden="true"><i /><i /><i /></div>
      <Toolbar className="bar" aria-label="Viewer" items={[
        <ToolbarTitle title="Desk Friends" subtitle={<>by Printlook<span className="more"> • CC BY 4.0 • 4 plates</span></>} />, 'spacer',
        [{ label: 'Background', icon: icons.backdrop, pressed: panel === 'backdrop', onSelect: toggle('backdrop') }, { label: 'Model Info', icon: icons.info, pressed: panel === 'info', onSelect: toggle('info') }],
        [{ label: 'Save Image', icon: icons.camera, onSelect: save }],
      ]} />
      <div className="compass">
        <Button className="home" size="sm" icon={icons.home} aria-label="Home" title="Home" onClick={() => stage.current.goHome()} />
        <canvas className="cube" ref={face} role="img" aria-label="View cube" />
      </div>
      {panel === 'backdrop' && <Glass className="panel swatches" variant="regular" role="group" aria-label="Background">
        {backdrops.map(b => <button key={b.id} type="button" title={b.name} aria-label={b.name} aria-pressed={b === backdrop} style={{ background: `linear-gradient(${b.top}, ${b.bottom})` }} onClick={() => setBackdrop(b)} />)}
      </Glass>}
      {panel === 'info' && <Glass className="panel info" variant="regular" role="group" aria-label="Model Info">
        <p>Four small prints that brighten up any desk: a one-eyed buddy, a rocket, a twisted vase and a set of gears that really turn.</p>
        <dl><dt>Profile</dt><dd>0.16 mm, 3 walls, 15% infill</dd><dt>Layer Height</dt><dd>0.16 mm</dd><dt>Materials</dt><dd>PLA</dd><dt>License</dt><dd>CC BY 4.0</dd></dl>
      </Glass>}
      <div className="foot">
        <div className="facts"><span className="size" onPointerEnter={bounds(true)} onPointerLeave={bounds(false)}>{size ? size.join(' × ') + ' mm' : ''}</span><span>1 part</span><span>{plate.time}</span><span>{plate.weight}</span>
          <span className="dots">{plate.colors.map(c => <i key={c} style={{ background: palette[c] }} />)}</span></div>
        <SegmentedControl aria-label="Plates" size="sm" items={plates.map(p => ({ value: p.id, label: p.name }))} value={plate.id} onValueChange={id => setPlate(plates.find(p => p.id === id))} />
      </div>
    </div>
  );
}

const poster = document.getElementById('viewer');
const able = () => { try { return 'DecompressionStream' in window && !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
if (poster && able()) {
  const host = document.createElement('div'); host.className = 'host'; poster.append(host);
  createRoot(host).render(<App poster={poster} />);
}
