import { CaretDown, Check, MapPin } from '@phosphor-icons/react'
import { useState } from 'react'
import { Cell, Sheet } from './ui'
import './city-picker.css'

/** 只有自托管了地图切片的城市可选（见 map/CityMap 的 TILES） */
export const CITIES = [
  { name: '上海', desc: '外滩 · 陆家嘴 · 衡复风貌区 · 老城厢' },
  { name: '苏州', desc: '平江路 · 观前街 · 山塘街' },
]

/** 城市胶囊 + 选择弹层 */
export function CityPicker({ city, onChange, tone = 'light' }: { city: string; onChange: (c: string) => void; tone?: 'light' | 'glass' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={`city-pill city-pill--${tone}`} onClick={() => setOpen(true)}>
        <MapPin size={14} weight="fill" />
        {city}
        <CaretDown size={11} weight="bold" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="选择城市">
        <div style={{ margin: '0 calc(var(--pad-x) * -1)' }}>
          {CITIES.map((c) => (
            <Cell
              key={c.name}
              icon={<MapPin size={20} weight={c.name === city ? 'fill' : 'regular'} />}
              title={c.name}
              desc={c.desc}
              right={c.name === city ? <Check size={18} weight="bold" color="var(--brand)" /> : null}
              onClick={() => {
                onChange(c.name)
                setOpen(false)
              }}
            />
          ))}
        </div>
      </Sheet>
    </>
  )
}
