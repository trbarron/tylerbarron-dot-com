import { getImageUrl } from '~/utils/cdn';

interface SpriteProps {
  species: string;
  /** Faces right, for the person's side of the field. */
  flip?: boolean;
  className?: string;
}

/** Decorative (`alt=""`): the species name is always rendered beside it. */
export default function Sprite({ species, flip = false, className = '' }: SpriteProps) {
  const file = species.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (
    <img
      src={getImageUrl(`pokemon-fight/${file}.png`)}
      alt=""
      width={56}
      height={56}
      loading="lazy"
      className={`m-0 aspect-square object-contain [image-rendering:pixelated] ${flip ? '-scale-x-100' : ''} ${className}`}
    />
  );
}
