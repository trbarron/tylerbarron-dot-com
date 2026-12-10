export interface ArticlePhotoData {
  src: string;
  alt: string;
  caption?: string;
}

interface ArticlePhotoProps {
  photo: ArticlePhotoData;
  index: number;
  /** Opens the page's lightbox at this photo. */
  onOpen: (index: number) => void;
  /** start: left-aligned; center: centered; narrow: centered at 80% width. */
  layout?: 'start' | 'center' | 'narrow';
}

const FRAME = {
  start: 'my-5 cursor-pointer',
  center: 'my-5 cursor-pointer text-center',
  narrow: 'mx-auto my-5 max-w-[80%] cursor-pointer text-center',
};

/** A captioned photo in a project write-up that opens the lightbox. */
export default function ArticlePhoto({ photo, index, onOpen, layout = 'start' }: ArticlePhotoProps) {
  const centered = layout !== 'start';
  return (
    <div onClick={() => onOpen(index)} className={FRAME[layout]}>
      <img
        src={photo.src}
        alt={photo.alt}
        className={centered ? 'mx-auto block h-auto max-w-full' : 'h-auto max-w-full'}
      />
      {photo.caption && (
        <p
          className={layout === 'narrow' ? 'mt-2.5 text-center text-sm text-gray-600' : 'mt-2.5 text-sm text-gray-600'}
        >
          {photo.caption}
        </p>
      )}
    </div>
  );
}
