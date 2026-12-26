import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

const ENTITY_HEX = {
    Workspace: 0xc2570d,
    Note: 0x2563eb,
    Decision: 0x7c3aed,
    Task: 0x059669,
    TeamMember: 0x0f766e,
    Blocker: 0xdc2626,
    Risk: 0xd97706,
    Meeting: 0x4f46e5,
    Project: 0x0284c7,
    KnowledgeChunk: 0x57534e
}

export default function MemoryGraph3D({ nodes = [], edges = [], selectedNodeId = null, onSelectNode, onWebGLUnavailable }) {
    const mountRef = useRef(null)
    const controlsRef = useRef(null)
    const cameraRef = useRef(null)
    const [hoveredLabel, setHoveredLabel] = useState('')

    const handleResetView = () => {
        if (cameraRef.current && controlsRef.current) {
            cameraRef.current.position.set(0, 6, 28)
            controlsRef.current.target.set(0, 0, 0)
            controlsRef.current.update()
        }
    }

    useEffect(() => {
        const container = mountRef.current
        if (!container) return undefined

        let renderer
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
        } catch {
            onWebGLUnavailable?.()
            return undefined
        }

        const width = container.clientWidth || 640
        const height = container.clientHeight || 520
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
        renderer.setSize(width, height)
        container.innerHTML = ''
        container.appendChild(renderer.domElement)

        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 300)
        camera.position.set(0, 6, 28)
        cameraRef.current = camera

        const controls = new OrbitControls(camera, renderer.domElement)
        controls.enableDamping = true
        controls.dampingFactor = 0.07
        controls.minDistance = 8
        controls.maxDistance = 80
        controlsRef.current = controls

        const ambient = new THREE.AmbientLight(0xfffbeb, 1.1)
        scene.add(ambient)
        const dirLight = new THREE.DirectionalLight(0xfde68a, 1.4)
        dirLight.position.set(14, 20, 18)
        scene.add(dirLight)

        // Position actual nodes in a clean 3D golden-angle spiral grouped by entityType
        const posMap = new Map()
        const meshes = []
        const disposables = []
        const nodeGeo = new THREE.SphereGeometry(0.62, 18, 18)
        disposables.push(nodeGeo)

        const count = Math.max(nodes.length, 1)
        nodes.forEach((n, i) => {
            const phi = Math.acos(1 - (2 * (i + 0.5)) / count)
            const theta = Math.PI * (1 + Math.sqrt(5)) * i
            const radius = 8 + (i % 3) * 2.8
            const x = radius * Math.sin(phi) * Math.cos(theta)
            const y = radius * Math.cos(phi) * 0.72
            const z = radius * Math.sin(phi) * Math.sin(theta)
            const vec = new THREE.Vector3(x, y, z)
            posMap.set(String(n._id), vec)

            const isSelected = String(n._id) === String(selectedNodeId)
            const mat = new THREE.MeshStandardMaterial({
                color: ENTITY_HEX[n.entityType] || 0x78716c,
                roughness: 0.35,
                metalness: 0.25,
                emissive: isSelected ? 0xc2570d : 0x000000,
                emissiveIntensity: isSelected ? 0.55 : 0
            })
            disposables.push(mat)
            const mesh = new THREE.Mesh(nodeGeo, mat)
            mesh.position.copy(vec)
            if (isSelected) mesh.scale.setScalar(1.45)
            mesh.userData = { node: n }
            scene.add(mesh)
            meshes.push(mesh)
        })

        // Draw actual provenance edges
        const edgeMat = new THREE.LineBasicMaterial({ color: 0xa8a29e, transparent: true, opacity: 0.45 })
        disposables.push(edgeMat)
        edges.forEach((e) => {
            const p1 = posMap.get(String(e.fromNode))
            const p2 = posMap.get(String(e.toNode))
            if (!p1 || !p2) return
            const lineGeo = new THREE.BufferGeometry().setFromPoints([p1, p2])
            disposables.push(lineGeo)
            scene.add(new THREE.Line(lineGeo, edgeMat))
        })

        const raycaster = new THREE.Raycaster()
        const pointer = new THREE.Vector2()

        const onPointerMove = (ev) => {
            const rect = renderer.domElement.getBoundingClientRect()
            pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
            pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1
            raycaster.setFromCamera(pointer, camera)
            const hits = raycaster.intersectObjects(meshes, false)
            if (hits.length > 0) {
                const n = hits[0].object.userData.node
                setHoveredLabel(`${n.entityType}: ${n.label || n.title || ''}`)
                renderer.domElement.style.cursor = 'pointer'
            } else {
                setHoveredLabel('')
                renderer.domElement.style.cursor = 'grab'
            }
        }

        const onClick = (ev) => {
            const rect = renderer.domElement.getBoundingClientRect()
            pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
            pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1
            raycaster.setFromCamera(pointer, camera)
            const hits = raycaster.intersectObjects(meshes, false)
            if (hits.length > 0) {
                const n = hits[0].object.userData.node
                controls.target.copy(hits[0].object.position)
                onSelectNode?.(n)
            }
        }

        const onResize = () => {
            if (!container) return
            const w = container.clientWidth || 640
            const h = container.clientHeight || 520
            camera.aspect = w / h
            camera.updateProjectionMatrix()
            renderer.setSize(w, h)
        }

        renderer.domElement.addEventListener('pointermove', onPointerMove)
        renderer.domElement.addEventListener('click', onClick)
        window.addEventListener('resize', onResize)

        let rafId = 0
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        const animate = () => {
            rafId = requestAnimationFrame(animate)
            if (document.hidden) return
            if (!reduced) {
                scene.rotation.y += 0.0008
            }
            controls.update()
            renderer.render(scene, camera)
        }
        rafId = requestAnimationFrame(animate)

        return () => {
            cancelAnimationFrame(rafId)
            renderer.domElement.removeEventListener('pointermove', onPointerMove)
            renderer.domElement.removeEventListener('click', onClick)
            window.removeEventListener('resize', onResize)
            controls.dispose()
            disposables.forEach((d) => d.dispose())
            renderer.dispose()
            if (renderer.domElement?.parentNode === container) {
                container.removeChild(renderer.domElement)
            }
        }
    }, [nodes, edges, selectedNodeId, onSelectNode, onWebGLUnavailable])

    return (
        <div className="relative w-full h-full">
            <div ref={mountRef} className="w-full h-full" />
            <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
                <span className="px-2.5 py-1 rounded-full text-[10px] font-medium sync-glass text-ink">
                    Drag to orbit · Scroll to zoom · Click node to inspect
                </span>
                {hoveredLabel && (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-accent text-accent-fg shadow-xs">
                        {hoveredLabel}
                    </span>
                )}
            </div>
            <button
                type="button"
                onClick={handleResetView}
                className="cursor-pointer absolute bottom-3 right-3 px-3 py-1.5 rounded-full text-[11px] font-medium sync-glass text-ink hover:border-accent"
            >
                Reset View
            </button>
        </div>
    )
}
