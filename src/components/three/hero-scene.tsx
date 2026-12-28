"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { BackSide, DoubleSide, Euler, FrontSide, LatheGeometry, MathUtils, NeutralToneMapping, PMREMGenerator, Plane, Quaternion, RepeatWrapping, Vector2, Vector3, type DirectionalLight, type Group, type Material, type Mesh, type Scene, type WebGLRenderer } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { brand } from "@/config/brand";
import type { DocumentView } from "@/modules/documents/view";
import { LEAF, bend, leafGeometry } from "./paper";
import { MARK_AT, drawBinding, drawChit, drawInvoice, drawShade, drawTag, edgeTexture, inkMark, textureOf } from "./textures";

gsap.registerPlugin(ScrollTrigger);

/** Front to back. The original is the leaf that tears off. */
const COPIES = [
  { paper: "#fefefc", label: "Original for recipient", lift: 0.2, curl: 1.15 },
  { paper: "#f4bcc6", label: "Duplicate for transporter", lift: 0.11, curl: 0.72 },
  { paper: "#f6dc5c", label: "Triplicate for supplier", lift: 0.04, curl: 0.34 },
] as const;

const CHIT = '[data-s="chit"]';
const BLOCK = 0.32;
const BINDING = 0.27;
/** How the book sits when nothing touches it: leaning back, its cut edges towards the light. */
const REST = { pitch: -0.3, yaw: -0.46, roll: 0.05 };
const REACH = { pitch: 0.2, yaw: 0.34 };
const TAGS = [
  { label: "CGST", ground: "#232840", at: [-1.42, -0.02, 0.32] },
  { label: "SGST", ground: "#a92f52", at: [-1.3, -0.55, 0.44] },
] as const;
const STAMP_REST = new Vector3(1.32, -1.42, 0.75);

const mix = MathUtils.lerp;
const smooth = MathUtils.smoothstep;

/** A turned handle, drawn as the outline a lathe would follow. */
const handleGeometry = () => new LatheGeometry(
  [[0, 0], [0.17, 0], [0.17, 0.05], [0.09, 0.11], [0.07, 0.24], [0.11, 0.38], [0.18, 0.5], [0.2, 0.61], [0.16, 0.71], [0.08, 0.76], [0, 0.77]].map(([x, y]) => new Vector2(x, y)), 40);

/** A small studio for the paper, lacquer and rubber to reflect. */
function addStudio(gl: WebGLRenderer, scene: Scene) {
  const generator = new PMREMGenerator(gl);
  const room = new RoomEnvironment();
  scene.environment = generator.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.5;
  room.dispose();
  generator.dispose();
}

interface SceneProps { view: DocumentView; font: string; anchor: RefObject<HTMLDivElement | null>; onReady: () => void }

function BillBook({ view, font, anchor, onReady }: SceneProps) {
  const { invalidate, gl, setDpr } = useThree();
  const book = useRef<Group>(null);
  const leaf = useRef<Group>(null);
  const stamp = useRef<Group>(null);
  const tags = useRef<(Group | null)[]>([]);
  const lights = useRef<Group>(null);
  const key = useRef<DirectionalLight>(null);
  const shade = useRef<Mesh>(null);

  // Everything that moves reads from these. GSAP writes them; the frame loop draws them.
  const pointer = useRef({ x: 0, y: 0, near: 0, smoothX: 0, smoothY: 0, smoothNear: 0 });
  const scroll = useRef({ turn: 0, peel: 0, fly: 0, flip: 0 });
  const act = useRef({ enter: 0, over: 0, down: 0, hit: 0 });
  const clock = useRef({ time: 0, frames: 0, slow: 0, calm: false });
  /** Where the next section shows its rough chit. */
  const slot = useRef<HTMLElement | null>(null);
  const hero = useRef<HTMLElement | null>(null);

  const parts = useMemo(() => {
    const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const invoices = COPIES.map((copy) => drawInvoice(view, copy.paper, font, copy.label));
    const chit = document.querySelector<HTMLElement>(CHIT);
    const back = chit && textureOf(drawChit(chit), anisotropy);
    // Seen from behind, so it is mirrored to read the right way round.
    back?.center.set(0.5, 0.5);
    back?.repeat.set(-1, 1);
    if (back) back.wrapS = RepeatWrapping;
    const edges = edgeTexture();
    edges.repeat.set(1, 9);
    const sideEdges = edgeTexture();
    sideEdges.repeat.set(1, 9);
    sideEdges.center.set(0.5, 0.5);
    sideEdges.rotation = Math.PI / 2;
    return {
      original: invoices[0]!, back, edges, sideEdges,
      papers: invoices.map((canvas) => textureOf(canvas, anisotropy)),
      leaves: COPIES.map(() => leafGeometry()),
      binding: textureOf(drawBinding(brand.name, font), anisotropy),
      tagFaces: TAGS.map((tag) => textureOf(drawTag(`${tag.label} 9%`, view.totals.find((row) => row.label === tag.label)?.value ?? "", font, tag.ground), anisotropy)),
      tag: new RoundedBoxGeometry(0.92, 0.38, 0.07, 3, 0.035),
      handle: handleGeometry(),
      shade: textureOf(drawShade()),
      seam: new Plane(new Vector3(0, 1, 0), 0),
      foot: new RoundedBoxGeometry(0.98, 0.42, 0.15, 3, 0.05),
    };
  }, [view, font, gl]);

  useEffect(() => () => {
    [parts.back, parts.shade, parts.edges, parts.sideEdges, parts.binding, parts.tag, parts.handle, parts.foot, ...parts.papers, ...parts.leaves, ...parts.tagFaces].forEach((part) => part?.dispose());
  }, [parts]);

  useEffect(() => {
    const area = anchor.current;
    const section = area?.closest("section");
    if (!area || !section) return;
    let inked = false;
    const press = gsap.timeline({ paused: true, onUpdate: () => invalidate(), defaults: { ease: "power3.inOut" } })
      .to(act.current, { over: 1, duration: 0.6 })
      .to(act.current, { down: 1, duration: 0.14, ease: "power4.in" })
      .call(() => {
        if (inked) return;
        inked = true;
        inkMark(parts.original, font);
        parts.papers[0]!.needsUpdate = true;
      })
      .to(act.current, { hit: 1, duration: 0.07, ease: "power2.out" }, "<")
      .to(act.current, { hit: 0, duration: 0.9, ease: "elastic.out(1, 0.35)" })
      .to(act.current, { down: 0, duration: 0.3, ease: "power2.out" }, "<0.1")
      .to(act.current, { over: 0, duration: 0.85 }, "<0.12");
    const context = gsap.context(() => {
      gsap.to(act.current, { enter: 1, duration: 1.5, ease: "power3.out" });
      gsap.delayedCall(1.15, () => press.play());
      // The hero's own scroll: the book turns, its top leaf peels, tears off and flies to the next section.
      gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: section, start: 0, end: "bottom top", scrub: 0.35, onUpdate: () => invalidate() }, onUpdate: () => invalidate() })
        .to(scroll.current, { turn: 1, duration: 1, ease: "sine.inOut" }, 0)
        .to(scroll.current, { peel: 1, duration: 0.34, ease: "power2.in" }, 0.02)
        .to(scroll.current, { fly: 1, duration: 0.72, ease: "sine.inOut" }, 0.28)
        .to(scroll.current, { flip: 1, duration: 0.5, ease: "sine.inOut" }, 0.4);
    });

    const move = (event: PointerEvent) => {
      const box = area.getBoundingClientRect();
      const x = (event.clientX - box.left - box.width / 2) / innerWidth;
      const y = (event.clientY - box.top - box.height / 2) / innerHeight;
      Object.assign(pointer.current, { x: MathUtils.clamp(x * 1.7, -1, 1), y: MathUtils.clamp(y * 1.9, -1, 1), near: 1 - Math.min(1, Math.hypot(x, y) * 2.6) });
      invalidate();
    };
    const stampAgain = () => { if (!press.isActive()) press.restart(); };
    addEventListener("pointermove", move, { passive: true });
    area.addEventListener("click", stampAgain);
    return () => {
      removeEventListener("pointermove", move);
      area.removeEventListener("click", stampAgain);
      press.kill();
      context.revert();
    };
  }, [anchor, font, invalidate, parts]);

  // The chit belongs to the next section. It is hidden only while its flying copy is on the way.
  useEffect(() => {
    const place = document.querySelector<HTMLElement>(CHIT)?.parentElement ?? null;
    slot.current = place;
    hero.current = anchor.current?.closest("section") ?? null;
    return () => { if (place) place.style.opacity = ""; };
  }, [anchor]);

  useFrame(({ viewport, size, gl, camera }, delta) => {
    const area = anchor.current?.getBoundingClientRect();
    if (!area || !hero.current || !book.current || !leaf.current || !stamp.current || !lights.current || !key.current || !shade.current) return;
    const step = Math.min(delta, 1 / 8);
    const { turn, peel, flip } = scroll.current;
    const fly = slot.current ? scroll.current.fly : 0;
    const { enter, over, down, hit } = act.current;
    const time = (clock.current.time += step);
    const p = pointer.current;
    p.smoothX = MathUtils.damp(p.smoothX, p.x, 4.5, step);
    p.smoothY = MathUtils.damp(p.smoothY, p.y, 4.5, step);
    p.smoothNear = MathUtils.damp(p.smoothNear, p.near, 3, step);

    // One canvas pixel in scene units, so the scene can follow elements on the page.
    const unit = viewport.height / size.height;
    const frame = gl.domElement.getBoundingClientRect();
    const place = (x: number, y: number) => [(x - frame.left - frame.width / 2) * unit, (frame.top + frame.height / 2 - y) * unit] as const;

    const [homeX, homeY] = place(area.left + area.width / 2, area.top + area.height / 2);
    const scale = Math.min(area.height * 0.82 / (LEAF.height + BINDING), area.width * 0.64 / LEAF.width) * unit;
    const bob = Math.sin(time * 1.05) * 0.05;
    book.current.position.set(homeX + p.smoothX * 0.12 - 0.05, homeY + bob - (1 - enter) * 2.2 - 0.08, -hit * 0.16);
    book.current.rotation.set(
      REST.pitch + p.smoothY * REACH.pitch + Math.sin(time * 0.8) * 0.028 - turn * 0.42 - hit * 0.05 - (1 - enter) * 0.7,
      REST.yaw + p.smoothX * REACH.yaw + Math.sin(time * 0.62) * 0.05 + turn * 0.75 + (1 - enter) * 1.9,
      REST.roll + Math.sin(time * 0.5) * 0.012 + turn * 0.1);
    book.current.scale.setScalar(scale);
    book.current.updateMatrixWorld();

    // Leaves: a breath at rest, more lift as the pointer comes near, flat under the stamp.
    const settle = 1 - over * 0.9;
    const riffle = Math.sin(Math.min(1, enter) * Math.PI);
    COPIES.forEach((copy, i) => {
      const rest = copy.lift + riffle * (0.9 - i * 0.28) + p.smoothNear * (0.16 - i * 0.045);
      const attached = i === 0 ? peel * 1.5 : peel * 0.2 * (1 - fly);
      bend(parts.leaves[i]!, {
        lift: i === 0 ? mix(rest * settle + attached, 0, smooth(fly, 0, 0.75)) : rest * settle + attached,
        curl: (copy.curl + p.smoothNear * 0.3 + Math.sin(time * 1.1 - i * 0.7) * 0.07) * settle * (i === 0 ? 1 - smooth(fly, 0, 0.6) : 1),
        flutter: (0.022 + (i === 0 ? Math.sin(fly * Math.PI) * 0.42 : 0)) * settle * (i === 0 ? 1 - smooth(fly, 0.8, 1) : 1),
        time: time + i * 0.6 + fly * 5,
      });
    });

    // The original rides on the book until it tears, then travels to the chit's place on the page.
    const seat = book.current.localToWorld(new Vector3(0, 0, 0.04));
    leaf.current.position.copy(seat);
    leaf.current.quaternion.copy(book.current.quaternion);
    leaf.current.scale.setScalar(scale);
    if (fly > 0 && slot.current) {
      const box = slot.current.getBoundingClientRect();
      const [x, y] = place(box.left + box.width / 2, box.top + box.height / 2);
      const arc = Math.sin(fly * Math.PI);
      leaf.current.position.lerp(new Vector3(x, y, 0), fly).add(new Vector3(arc * 0.35, 0, arc * 1.5));
      leaf.current.quaternion.slerp(new Quaternion().setFromEuler(new Euler(0, 0, MathUtils.degToRad(5))), fly)
        .multiply(new Quaternion().setFromEuler(new Euler(arc * -0.5, flip * Math.PI, arc * 0.16)));
      const shape = smooth(flip, 0.3, 0.9);
      leaf.current.scale.set(mix(scale, box.width * unit / LEAF.width, shape), mix(scale, box.height * unit / LEAF.height, shape), scale);
    }
    const landed = smooth(fly, 0.95, 1);
    leaf.current.traverse((part) => { if ("material" in part) (part.material as Material).opacity = 1 - landed; });
    if (slot.current) slot.current.style.opacity = landed === 1 ? "" : String(landed);

    stamp.current.position.set(
      mix(STAMP_REST.x * (1 + turn * 1.4) + p.smoothX * 0.22, MARK_AT.x, over),
      mix(STAMP_REST.y - p.smoothY * 0.06 + Math.sin(time * 1.25 + 1) * 0.07, MARK_AT.y, over),
      mix(mix(STAMP_REST.z + turn * 0.6 + (1 - enter) * 3, 0.62, over), 0.05, down));
    stamp.current.rotation.set(mix(0.72 + Math.sin(time * 0.9) * 0.06, 0, over), mix(0.42 + p.smoothX * 0.25, 0, over), mix(-0.3, MARK_AT.turn, over));
    TAGS.forEach((tag, i) => {
      const shown = smooth(enter, 0.45 + i * 0.15, 1);
      tags.current[i]?.position.set(tag.at[0] * (1 - turn * 0.3) + p.smoothX * (0.2 + i * 0.1), tag.at[1] - p.smoothY * 0.14 + Math.sin(time * 1.2 + i * 1.9) * 0.05, tag.at[2] + turn * 0.7);
      tags.current[i]?.rotation.set(0, 0.2 + p.smoothX * 0.18, Math.sin(time * 0.8 + i * 2) * 0.025);
      tags.current[i]?.scale.setScalar(Math.max(0.001, shown));
    });

    lights.current.position.set(book.current.position.x, book.current.position.y, 0);
    key.current.position.set(-3.4 + p.smoothX * 1.6, 5 - p.smoothY * 1.2, 6.2);

    // The shadow narrows as the book turns side on, and lags behind the pointer's side.
    shade.current.scale.set(scale * Math.max(0.35, Math.cos(book.current.rotation.y)) * 1.05, scale * 1.05, 1);
    shade.current.position.set(0.75 - p.smoothX * 0.45, -0.95 + p.smoothY * 0.2 - bob * 1.5, -1.8);
    // It falls on the yellow page only, so it stops at the tear. It lies further back than the page, hence the ratio.
    parts.seam.setComponents(0, 1, 0, -place(0, hero.current.getBoundingClientRect().bottom)[1] * (camera.position.z + 1.8) / camera.position.z);

    // Report ready only after a frame has reached the screen.
    const pace = clock.current;
    if (++pace.frames === 3) onReady();
    // After a second of slow frames in a row, draw fewer pixels. If that is not enough, move only when the visitor moves something.
    pace.slow = pace.frames > 3 && delta > 1 / 25 ? pace.slow + Math.min(delta, 0.3) : 0;
    if (pace.slow > 1) {
      pace.slow = 0;
      if (gl.getPixelRatio() > 1) setDpr(1); else pace.calm = true;
    }
    // Runs while any of it can be seen. Scrolling back up starts it again.
    gl.domElement.style.visibility = fly === 1 ? "hidden" : "";
    const settling = enter < 1 || over > 0 || Math.abs(p.x - p.smoothX) + Math.abs(p.y - p.smoothY) + Math.abs(p.near - p.smoothNear) > 0.01;
    if (fly < 1 && (!pace.calm || settling)) invalidate();
  });

  return (
    <>
      <group ref={lights}>
        <directionalLight ref={key} intensity={2.4} color="#fffaf3" castShadow shadow-mapSize={[2048, 2048]} shadow-radius={7} shadow-bias={-0.0004} shadow-normalBias={0.02}
          shadow-camera-left={-4.2} shadow-camera-right={4.2} shadow-camera-top={4.2} shadow-camera-bottom={-4.2} shadow-camera-near={0.5} shadow-camera-far={18} />
        <directionalLight position={[5, -1.5, 2.5]} intensity={0.7} color="#c9d4ff" />
        {/* The soft shadow the book leaves on the page behind it. */}
        <mesh ref={shade} position={[0.75, -0.95, -1.8]}><planeGeometry args={[LEAF.width * 2, LEAF.height * 2]} /><meshBasicMaterial map={parts.shade} clippingPlanes={[parts.seam]} transparent depthWrite={false} toneMapped={false} /></mesh>
      </group>

      <group ref={book}>
        <mesh position={[0.02, 0.11, -BLOCK - 0.03]} castShadow receiveShadow><boxGeometry args={[LEAF.width + 0.1, LEAF.height + BINDING + 0.08, 0.06]} /><meshStandardMaterial color="#232840" roughness={0.85} envMapIntensity={0.4} /></mesh>
        <mesh position={[0, 0, -BLOCK / 2]} castShadow receiveShadow>
          <boxGeometry args={[LEAF.width, LEAF.height, BLOCK]} />
          {[0, 1].map((side) => <meshStandardMaterial key={side} attach={`material-${side}`} map={parts.sideEdges} roughness={0.9} />)}
          {[2, 3].map((side) => <meshStandardMaterial key={side} attach={`material-${side}`} map={parts.edges} roughness={0.9} />)}
          {[4, 5].map((side) => <meshStandardMaterial key={side} attach={`material-${side}`} color="#fbfaf4" roughness={0.9} />)}
        </mesh>
        {[1, 2].map((i) => (
          <mesh key={i} geometry={parts.leaves[i]} position={[0, 0, 0.04 - i * 0.012]} castShadow receiveShadow><meshStandardMaterial map={parts.papers[i]} side={DoubleSide} roughness={0.78} /></mesh>
        ))}
        <mesh position={[0, LEAF.height / 2 + BINDING / 2 - 0.03, -BLOCK / 2 + 0.035]} castShadow receiveShadow>
          <boxGeometry args={[LEAF.width + 0.05, BINDING, BLOCK + 0.13]} />
          {[0, 1, 2, 3, 5].map((side) => <meshStandardMaterial key={side} attach={`material-${side}`} color="#232840" roughness={0.9} envMapIntensity={0.4} />)}
          <meshStandardMaterial attach="material-4" map={parts.binding} roughness={0.9} envMapIntensity={0.4} />
        </mesh>
        {TAGS.map((tag, i) => (
          <group key={tag.label} ref={(group) => { tags.current[i] = group; }}>
            <mesh geometry={parts.tag} castShadow><meshStandardMaterial color={tag.ground} roughness={0.35} /></mesh>
            <mesh position={[0, 0, 0.0355]}><planeGeometry args={[0.82, 0.333]} /><meshStandardMaterial map={parts.tagFaces[i]} roughness={0.95} envMapIntensity={0.25} /></mesh>
          </group>
        ))}
        <group ref={stamp}>
          <mesh position={[0, 0, 0.02]} castShadow><boxGeometry args={[0.92, 0.36, 0.04]} /><meshStandardMaterial color="#7d1f3a" roughness={0.9} /></mesh>
          <mesh geometry={parts.foot} position={[0, 0, 0.115]} castShadow receiveShadow><meshStandardMaterial color="#a92f52" roughness={0.3} /></mesh>
          <mesh geometry={parts.handle} position={[0, 0, 0.19]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow><meshStandardMaterial color="#232840" roughness={0.18} metalness={0.1} /></mesh>
        </group>
      </group>

      <group ref={leaf}>
        <mesh geometry={parts.leaves[0]} castShadow receiveShadow><meshStandardMaterial map={parts.papers[0]} side={FrontSide} shadowSide={DoubleSide} transparent roughness={0.78} /></mesh>
        <mesh geometry={parts.leaves[0]} receiveShadow><meshStandardMaterial map={parts.back} side={BackSide} transparent roughness={0.85} /></mesh>
      </group>
    </>
  );
}

export default function HeroScene({ onLost, ...props }: SceneProps & { onLost: () => void }) {
  return (
    <Canvas style={{ pointerEvents: "none" }} frameloop="demand" shadows="percentage" dpr={[1, 1.75]} resize={{ scroll: false }} camera={{ position: [0, 0, 12], fov: 28 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance", toneMapping: NeutralToneMapping }}
      onCreated={({ gl, scene }) => {
        addStudio(gl, scene);
        gl.localClippingEnabled = true;
        gl.domElement.addEventListener("webglcontextlost", onLost, { once: true });
      }}>
      <BillBook {...props} />
    </Canvas>
  );
}
