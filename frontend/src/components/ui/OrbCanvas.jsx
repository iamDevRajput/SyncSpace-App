import { useEffect, useRef } from 'react'
import * as THREE from 'three'

const STATE_CONFIG = {
    idle: { color: 0xc2570d, wire: 0xf59e0b, speed: 0.45, scale: 1.0, pulse: 0.03 },
    listening: { color: 0xd97706, wire: 0xfbbf24, speed: 1.6, scale: 1.08, pulse: 0.12 },
    thinking: { color: 0xb45309, wire: 0xf59e0b, speed: 2.2, scale: 1.03, pulse: 0.07 },
    generating: { color: 0xc2570d, wire: 0xfde68a, speed: 2.6, scale: 1.06, pulse: 0.09 },
    success: { color: 0x16a34a, wire: 0x86efac, speed: 0.8, scale: 1.05, pulse: 0.04 },
    error: { color: 0xdc2626, wire: 0xfca5a5, speed: 0.3, scale: 0.96, pulse: 0.02 }
}

export default function OrbCanvas({ state = 'idle', size = 84, onWebGLUnavailable }) {
    const mountRef = useRef(null)
    const stateRef = useRef(state)

    useEffect(() => {
        stateRef.current = state
    }, [state])

    useEffect(() => {
        const container = mountRef.current
        if (!container) return undefined

        let renderer
        try {
            renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
        } catch {
            onWebGLUnavailable?.()
            return undefined
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
        renderer.setPixelRatio(dpr)
        renderer.setSize(size, size)
        container.innerHTML = ''
        container.appendChild(renderer.domElement)

        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
        camera.position.z = 3.2

        const coreGeo = new THREE.IcosahedronGeometry(0.85, 2)
        const coreMat = new THREE.MeshStandardMaterial({
            color: STATE_CONFIG.idle.color,
            roughness: 0.28,
            metalness: 0.35
        })
        const coreMesh = new THREE.Mesh(coreGeo, coreMat)
        scene.add(coreMesh)

        const wireGeo = new THREE.IcosahedronGeometry(1.06, 1)
        const wireMat = new THREE.MeshBasicMaterial({
            color: STATE_CONFIG.idle.wire,
            wireframe: true,
            transparent: true,
            opacity: 0.42
        })
        const wireMesh = new THREE.Mesh(wireGeo, wireMat)
        scene.add(wireMesh)

        const ringGeo = new THREE.TorusGeometry(1.24, 0.022, 8, 48)
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0xc2570d,
            transparent: true,
            opacity: 0.35
        })
        const ringMesh = new THREE.Mesh(ringGeo, ringMat)
        ringMesh.rotation.x = Math.PI / 3
        scene.add(ringMesh)

        const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.9)
        keyLight.position.set(2.5, 3, 4)
        scene.add(keyLight)

        const fillLight = new THREE.AmbientLight(0xfde68a, 0.85)
        scene.add(fillLight)

        let rafId = 0
        let lastTime = performance.now()
        let elapsed = 0

        const tick = (now) => {
            rafId = requestAnimationFrame(tick)
            if (document.hidden) {
                lastTime = now
                return
            }
            const dt = Math.min((now - lastTime) / 1000, 0.05)
            lastTime = now
            elapsed += dt

            const cfg = STATE_CONFIG[stateRef.current] || STATE_CONFIG.idle
            coreMat.color.lerp(new THREE.Color(cfg.color), 0.1)
            wireMat.color.lerp(new THREE.Color(cfg.wire), 0.1)

            coreMesh.rotation.y += dt * cfg.speed
            coreMesh.rotation.x += dt * cfg.speed * 0.45
            wireMesh.rotation.y -= dt * cfg.speed * 0.7
            wireMesh.rotation.z += dt * cfg.speed * 0.3
            ringMesh.rotation.z += dt * cfg.speed * 0.9

            const breathe = cfg.scale + Math.sin(elapsed * (cfg.speed * 3.2)) * cfg.pulse
            coreMesh.scale.setScalar(breathe)
            wireMesh.scale.setScalar(breathe * 1.02)

            renderer.render(scene, camera)
        }

        rafId = requestAnimationFrame(tick)

        return () => {
            cancelAnimationFrame(rafId)
            coreGeo.dispose()
            coreMat.dispose()
            wireGeo.dispose()
            wireMat.dispose()
            ringGeo.dispose()
            ringMat.dispose()
            renderer.dispose()
            if (renderer.domElement?.parentNode === container) {
                container.removeChild(renderer.domElement)
            }
        }
    }, [size, onWebGLUnavailable])

    return <div ref={mountRef} style={{ width: size, height: size }} className="shrink-0" aria-hidden="true" />
}
