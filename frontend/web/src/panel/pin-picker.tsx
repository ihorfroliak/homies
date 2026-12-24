"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { getVersion, Map as MapLibre, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { p } from "./copy";
import styles from "./panel.module.css";

export type Pin = { latitude: number; longitude: number };
const KRAKOW: [number, number] = [19.945, 50.06];

/** Where the building stands. Optional, and never shown publicly: the listing gets a ~550 m cell. */
export function PinPicker({ pin, onPin }: { pin?: Pin; onPin: (pin?: Pin) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const marker = useRef<Marker | undefined>(undefined);
  const map = useRef<MapLibre | undefined>(undefined);
  const report = useRef(onPin);
  useEffect(() => { report.current = onPin; }, [onPin]);
  useEffect(() => {
    if (!box.current) return;
    setWorkerUrl(`/vendor/maplibre-gl-${getVersion()}/maplibre-gl-worker.mjs`);
    const view = new MapLibre({ container: box.current, style: process.env.NEXT_PUBLIC_MAP_STYLE_URL!, center: KRAKOW, zoom: 11, dragRotate: false, attributionControl: { compact: true } });
    map.current = view;
    view.addControl(new NavigationControl({ showCompass: false }), "top-right");
    view.on("click", (event) => report.current({ latitude: Number(event.lngLat.lat.toFixed(6)), longitude: Number(event.lngLat.lng.toFixed(6)) }));
    return () => { map.current = undefined; view.remove(); };
  }, []);
  useEffect(() => {
    marker.current?.remove();
    marker.current = pin && map.current ? new Marker({ color: "#0b6b4f" }).setLngLat([pin.longitude, pin.latitude]).addTo(map.current) : undefined;
  }, [pin]);
  return <div className={styles.pin} role="group" aria-label={p.pin}><div ref={box} className={styles.pinMap} /></div>;
}
