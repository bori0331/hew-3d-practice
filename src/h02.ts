import './h02.css'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createHouse, ROOM } from './houseModel'
import { disposeScene, type FlowApi, type Mounted } from './flow'
import { onThemeChange, sceneBackground } from './theme'

export function mount(app: HTMLElement, flow: FlowApi): Mounted {
  document.title = 'HOLO HOUSE | ジャンル選択 H-02'
  const listeners = new AbortController()
  let alive = true
  let animationFrameId = 0

  type Genre = {
    name: string
    description: string
    style: 'modern' | 'natural' | 'japanese'
  }

  const genres: Genre[] = [
    {
      name: 'モダン',
      description: '直線的でシンプルなデザイン。大きな窓と落ち着いた色合いで、開放感のある空間を表現します。',
      style: 'modern',
    },
    {
      name: 'ナチュラル',
      description: '木の温もりと自然素材を活かしたデザイン。明るく、ゆったりと過ごせる空間をイメージしています。',
      style: 'natural',
    },
    {
      name: '和風',
      description: '落ち着いた色と和の要素を取り入れたデザイン。伝統的な雰囲気と暮らしやすさを両立します。',
      style: 'japanese',
    },
  ]

  app.innerHTML = `
    <main class="genre-screen">
      <header class="genre-header">
        <div class="genre-logo"><span>HOLO HOUSE</span></div>
        <div class="genre-heading">
          <h1>ジャンル選択</h1>
          <p>理想の住まいのスタイルを選んでください</p>
        </div>
        <span class="screen-code">H-02 / GENRE SELECT</span>
      </header>

      <div class="model-stage" id="model-stage" aria-label="ジャンルモデル選択">
        <button class="arrow-button arrow-left" id="previous-button" aria-label="前のジャンル">‹</button>
        <button class="arrow-button arrow-right" id="next-button" aria-label="次のジャンル">›</button>
        <span class="model-label label-left" id="left-name"></span>
        <span class="model-label label-center" id="center-name"></span>
        <span class="model-label label-right" id="right-name"></span>
        <div class="swipe-hint">← 左右にスワイプ / 矢印キーで切り替え →</div>
      </div>

      <section class="description-panel">
        <div class="description-heading">
          <span class="description-number" id="description-number">02</span>
          <span>GENRE INFORMATION</span>
        </div>
        <h2 id="description-title">ナチュラル</h2>
        <p id="description-text"></p>
        <div class="hold-guide"><span class="hold-dot"></span> 中央のモデルを1秒以上ホールドして選択</div>
      </section>
      <p class="screen-message" id="screen-message" aria-live="polite"></p>
    </main>
  `

  const scene = new THREE.Scene()
  // 背景は画面の紙色と同じにして、家が「展示台の上の模型」のように見えるようにする
  const paperColor = sceneBackground() // 明るい / 黒いテーマに合わせた色（theme.css の --scene-bg）
  scene.background = paperColor
  scene.fog = new THREE.Fog(paperColor, 18, 34) // 奥の地面を背景色へなじませる
  const stopThemeWatch = onThemeChange(() => {
    paperColor.copy(sceneBackground())
    scene.fog?.color.copy(paperColor)
  })

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
  camera.position.set(0, 4.5, 16.5)
  camera.lookAt(0, 1.15, 0)

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.AgXToneMapping // 白い壁が飛びにくく、色が写真っぽく落ち着く
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.VSMShadowMap // ふちのやわらかい影

  const stage = document.querySelector<HTMLDivElement>('#model-stage')!
  stage.prepend(renderer.domElement)
  renderer.domElement.className = 'stage-canvas'

  // ---- 光：写真スタジオのような組み方 ----
  // 環境光（反射のもと）。外部ファイルを使わずに、室内スタジオの光を作る
  const pmrem = new THREE.PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const environment = pmrem.fromScene(studio, 0.04)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.55
  studio.dispose()
  pmrem.dispose()

  // 太陽（左上から。家の右下にやわらかい影を落とす）
  const sun = new THREE.DirectionalLight(0xfff0dd, 3.2)
  sun.position.set(-6, 10, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -9
  sun.shadow.camera.right = 9
  sun.shadow.camera.top = 7
  sun.shadow.camera.bottom = -7
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 30
  sun.shadow.radius = 9
  sun.shadow.blurSamples = 16
  sun.shadow.bias = -0.0005
  scene.add(sun)
  // 反対側からの弱い光（影側が真っ黒にならないように）
  const fill = new THREE.DirectionalLight(0xe9f0ff, 0.6)
  fill.position.set(6, 4, 5)
  scene.add(fill)
  // 空と地面の照り返し
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cdbb, 0.55))

  // 影だけを受け止める透明な地面（3 軒共通）
  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.22 }))
  shadowCatcher.rotation.x = -Math.PI / 2
  shadowCatcher.receiveShadow = true
  scene.add(shadowCatcher)

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy()

  // 接地影の画像（中心が濃く、外へ向かって消える楕円）
  const contactCanvas = document.createElement('canvas')
  contactCanvas.width = contactCanvas.height = 128
  const contactContext = contactCanvas.getContext('2d')!
  const gradient = contactContext.createRadialGradient(64, 64, 8, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(40,36,30,0.55)')
  gradient.addColorStop(0.55, 'rgba(40,36,30,0.18)')
  gradient.addColorStop(1, 'rgba(40,36,30,0)')
  contactContext.fillStyle = gradient
  contactContext.fillRect(0, 0, 128, 128)
  const contactShadowTexture = new THREE.CanvasTexture(contactCanvas)

  function makeHouse(style: Genre['style']) {
    const group = new THREE.Group()

    // H-03 と共通の家モデル（houseModel.ts）。質感の出る詳細版（壁の凹凸・木目の床）を使う。
    // 選んだ家がそのまま H-03 で分解されるので、見た目がつながる。
    const { group: house } = createHouse(style, { detail: 'full', maxAnisotropy })
    const houseScale = 0.48
    house.scale.setScalar(houseScale)
    house.position.y = ROOM.thickness * houseScale
    // H-03 では外れていく壁と屋根も、ここでは家の一部なので影を落とす（ガラスは除く）
    house.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      object.castShadow = !materials.some((material) => material.userData.glass === true)
      object.receiveShadow = true
    })
    group.add(house)

    // 足元の接地影（家の真下だけ少し濃く。宙に浮いて見えないようにする）
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.0), new THREE.MeshBasicMaterial({ map: contactShadowTexture, transparent: true, depthWrite: false, opacity: 0.55 }))
    contact.rotation.x = -Math.PI / 2
    contact.position.y = 0.003
    group.add(contact)

    return group
  }

  const models = genres.map((genre) => makeHouse(genre.style))

  // 各モデルの移動先と明るさを保存する
  // これらがないと画面更新時にエラーになり、3Dモデルが描画されない
  const modelTargets = models.map((_, index) => ({
    x: index === 0 ? -4.1 : index === 1 ? 0 : 4.1,
    z: index === 1 ? 0.8 : -2.2,
    scale: index === 1 ? 1.45 : 0.78,
    rotation: 0,
    brightness: index === 1 ? 1 : 0.78,
  }))
  const modelBrightness = models.map((_, index) => index === 1 ? 1 : 0.78)

  // 暗さをアニメーションで変更できるよう、元の色を保存する
  models.forEach((model) => {
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        const materials = Array.isArray(object.material) ? object.material : [object.material]
        materials.forEach((material) => {
          if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) {
            material.userData.baseColor = material.color.clone()
          }
        })
      }
    })
    scene.add(model)
  })

  let selectedIndex = 1
  let isHolding = false
  let holdTimer: number | undefined
  let pointerStartX = 0
  let pointerStartY = 0

  const leftName = document.querySelector<HTMLSpanElement>('#left-name')!
  const centerName = document.querySelector<HTMLSpanElement>('#center-name')!
  const rightName = document.querySelector<HTMLSpanElement>('#right-name')!
  const descriptionTitle = document.querySelector<HTMLHeadingElement>('#description-title')!
  const descriptionText = document.querySelector<HTMLParagraphElement>('#description-text')!
  const message = document.querySelector<HTMLParagraphElement>('#screen-message')!

  function updateScreen() {
    const leftIndex = (selectedIndex + genres.length - 1) % genres.length
    const rightIndex = (selectedIndex + 1) % genres.length

    leftName.textContent = genres[leftIndex].name
    centerName.textContent = genres[selectedIndex].name
    rightName.textContent = genres[rightIndex].name
    descriptionTitle.textContent = genres[selectedIndex].name
    descriptionText.textContent = genres[selectedIndex].description
    const number = document.querySelector<HTMLSpanElement>('#description-number')
    if (number) number.textContent = String(selectedIndex + 1).padStart(2, '0')

    models.forEach((_, index) => {
      const distance = (index - selectedIndex + genres.length) % genres.length
      const target = modelTargets[index]

      if (distance === 0) {
        target.x = 0
        target.z = 0.8
        target.scale = 1.55
        target.rotation = 0
        target.brightness = 1
      } else if (distance === 1) {
        target.x = 4.1
        target.z = -2.2
        target.scale = 0.78
        target.rotation = -0.24
        target.brightness = 0.78
      } else {
        target.x = -4.1
        target.z = -2.2
        target.scale = 0.78
        target.rotation = 0.24
        target.brightness = 0.78
      }
    })

    message.textContent = ''
  }

  function selectGenre(index: number) {
    if (dollyStart !== null) return
    selectedIndex = (index + genres.length) % genres.length
    updateScreen()
  }

   document.querySelector<HTMLButtonElement>('#previous-button')!.addEventListener('pointerdown', (event) => event.stopPropagation())
  document.querySelector<HTMLButtonElement>('#previous-button')!.addEventListener('pointerup', (event) => event.stopPropagation())
  document.querySelector<HTMLButtonElement>('#next-button')!.addEventListener('pointerdown', (event) => event.stopPropagation())
  document.querySelector<HTMLButtonElement>('#next-button')!.addEventListener('pointerup', (event) => event.stopPropagation())
  document.querySelector<HTMLButtonElement>('#previous-button')!.addEventListener('click', (event) => {
    event.stopPropagation()
    selectGenre(selectedIndex - 1)
  })
  document.querySelector<HTMLButtonElement>('#next-button')!.addEventListener('click', (event) => {
    event.stopPropagation()
    selectGenre(selectedIndex + 1)
  })

  stage.addEventListener('pointerdown', (event) => {
    pointerStartX = event.clientX
    pointerStartY = event.clientY
    isHolding = false

    const rect = stage.getBoundingClientRect()
    const relativeX = (event.clientX - rect.left) / rect.width
    const relativeY = (event.clientY - rect.top) / rect.height

    if (relativeY > 0.12 && relativeY < 0.88 && relativeX > 0.34 && relativeX < 0.66) {
      isHolding = true
      holdTimer = window.setTimeout(() => {
        if (isHolding) {
          const selectedGenre = genres[selectedIndex]
          sessionStorage.setItem('holoHouseSelectedGenre', JSON.stringify(selectedGenre))
          message.textContent = `「${selectedGenre.name}」を選択しました`
          isHolding = false
          // 選んだ家へカメラがぐっと寄ってから、そのまま H-03 の場面へつなぐ
          stage.classList.add('is-choosing')
          dollyStart = performance.now()
          window.setTimeout(() => flow.go('H03'), DOLLY_MS - 150)
        }
      }, 1000)
    }
  })

  stage.addEventListener('pointerup', (event) => {
    if (holdTimer !== undefined) window.clearTimeout(holdTimer)
    const differenceX = event.clientX - pointerStartX
    const differenceY = event.clientY - pointerStartY
    if (Math.abs(differenceX) > 45 && Math.abs(differenceX) > Math.abs(differenceY)) {
      isHolding = false
      selectGenre(selectedIndex + (differenceX < 0 ? 1 : -1))
      return
    }

    if (isHolding) {
      const rect = stage.getBoundingClientRect()
      const relativeX = (event.clientX - rect.left) / rect.width
      if (relativeX < 0.34) selectGenre(selectedIndex - 1)
      else if (relativeX > 0.66) selectGenre(selectedIndex + 1)
    }
    isHolding = false
  })

  function cancelHold() {
    isHolding = false
    if (holdTimer !== undefined) window.clearTimeout(holdTimer)
  }
  stage.addEventListener('pointerleave', cancelHold)
  stage.addEventListener('pointercancel', cancelHold)

  window.addEventListener('keydown', (event) => {
    if (dollyStart !== null) return
    if (event.key === 'ArrowLeft') selectGenre(selectedIndex - 1)
    if (event.key === 'ArrowRight') selectGenre(selectedIndex + 1)
  }, { signal: listeners.signal })

  function resize() {
    const { width, height } = stage.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(stage)
  resize()

  // 選択したときのカメラの寄り（ドリーイン）
  const DOLLY_MS = 1100
  let dollyStart: number | null = null
  const cameraFrom = new THREE.Vector3(0, 4.5, 16.5)
  const cameraTo = new THREE.Vector3(0, 2.4, 8.6)
  const lookFrom = new THREE.Vector3(0, 1.15, 0)
  const lookTo = new THREE.Vector3(0, 1.35, 0.8)
  const lookAt = new THREE.Vector3()

  function animate() {
    if (!alive) return
    animationFrameId = requestAnimationFrame(animate)
    if (dollyStart !== null) {
      const t = Math.min(1, (performance.now() - dollyStart) / DOLLY_MS)
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      camera.position.lerpVectors(cameraFrom, cameraTo, eased)
      camera.lookAt(lookAt.lerpVectors(lookFrom, lookTo, eased))
      flow.progress(0.5 + eased * 0.5)
    }
    models.forEach((model, index) => {
      const target = modelTargets[index]
      model.position.x += (target.x - model.position.x) * 0.085
      model.position.z += (target.z - model.position.z) * 0.085
      const currentScale = model.scale.x
      const nextScale = currentScale + (target.scale - currentScale) * 0.085
      model.scale.setScalar(nextScale)
      model.rotation.y += (target.rotation - model.rotation.y) * 0.085
      model.rotation.y += index === selectedIndex ? 0.0018 : 0.0008

      modelBrightness[index] += (target.brightness - modelBrightness[index]) * 0.09
      model.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          const materials = Array.isArray(object.material) ? object.material : [object.material]
          materials.forEach((material) => {
            if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) {
              const base = material.userData.baseColor as THREE.Color | undefined
              if (base) material.color.copy(base).multiplyScalar(modelBrightness[index])
            }
          })
        }
      })
    })
    renderer.render(scene, camera)
  }

  updateScreen()
  animate()

  flow.progress(0.3)
  return {
    dispose() {
      alive = false
      stopThemeWatch()
      cancelAnimationFrame(animationFrameId)
      listeners.abort()
      resizeObserver.disconnect()
      if (holdTimer !== undefined) window.clearTimeout(holdTimer)
      disposeScene(scene)
      environment.dispose()
      renderer.dispose()
    },
    snapshot() {
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/jpeg', 0.9)
    },
  }
}
