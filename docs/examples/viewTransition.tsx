import Image from '@rc-component/image';
import * as React from 'react';
import '../../assets/index.less';
import { defaultIcons } from './common';

const photo = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=1440&h=1440&fit=max&fm=jpg&q=81`;

const photos = [
  { src: photo('1511497584788-876760111969'), alt: 'Sunlight through a pine forest' },
  { src: photo('1500530855697-b586d89ba3ee'), alt: 'Road through a red rock canyon' },
  { src: photo('1510312305653-8ed496efae75'), alt: 'Tent on a hill at sunset' },
  { src: photo('1516483638261-f4dbaf036963'), alt: 'Colorful village on a coastal cliff' },
  { src: photo('1519681393784-d120267933ba'), alt: 'Milky Way above snowy mountains' },
  { src: photo('1533105079780-92b9be482077'), alt: 'Whitewashed steps leading to the sea' },
];

export default function ViewTransitionDemo() {
  const [viewTransition, setViewTransition] = React.useState(true);
  const [open, setOpen] = React.useState(false);
  const preview = { viewTransition, icons: defaultIcons };
  const thumbnail = {
    width: 112,
    height: 112,
    style: { objectFit: 'cover' as const, cursor: 'zoom-in' },
  };

  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={viewTransition}
          onChange={event => setViewTransition(event.target.checked)}
        />{' '}
        Enable view transitions
      </label>
      <h3>Controlled preview</h3>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <Image
          {...thumbnail}
          alt="Lakeside cabin in the mountains"
          src={photo('1470770841072-f978cf4d019e')}
          preview={{ ...preview, cover: false, open, onOpenChange: setOpen }}
        />
        <button type="button" onClick={() => setOpen(true)}>
          Open preview
        </button>
      </div>
      <h3>Preview group</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Image.PreviewGroup preview={preview}>
          {photos.map(({ src, alt }) => (
            <Image key={src} {...thumbnail} src={src} alt={alt} preview={{ cover: false }} />
          ))}
        </Image.PreviewGroup>
      </div>
    </>
  );
}
