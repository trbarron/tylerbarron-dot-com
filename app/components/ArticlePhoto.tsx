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
  start: 'my-5',
  center: 'my-5 text-center',
  narrow: 'mx-auto my-5 max-w-[80%] text-center',
};

/** A captioned photo in a project write-up that opens the lightbox. */
export default function ArticlePhoto({ photo, index, onOpen, layout = 'start' }: ArticlePhotoProps) {
  return (
    <div className={FRAME[layout]}>
      <button
        type="button"
        onClick={() => onOpen(index)}
        className="inline-block max-w-full cursor-zoom-in border-0 bg-transparent p-0 hover:bg-transparent"
      >
        <img src={photo.src} alt={photo.alt} className="block h-auto max-w-full" />
      </button>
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
