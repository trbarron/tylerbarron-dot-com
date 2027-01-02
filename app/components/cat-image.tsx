import { Loading } from '~/components/spinner';
import type { CatCameraImage } from '~/contracts/cat-tracker';
import { useJson } from '~/hooks/use-json';
import { CAT_TRACKER_API, unwrap } from '~/utils/cat-tracker';

export default function CatImage() {
  const { data, loading } = useJson(`${CAT_TRACKER_API}/image`, unwrap<CatCameraImage>);

  // The camera's frames are 4:3, so this holds the same space.
  if (loading)
    return <Loading className="mb-4 aspect-[4/3] w-full border-2 border-black bg-gray-100">Loading photo…</Loading>;
  if (!data) return <div className="mb-4 text-center font-bold text-black">Couldn’t load the photo.</div>;

  return (
    <div className="mb-4 text-center">
      <img
        src={`data:image/jpeg;base64,${data.image}`}
        alt="Cat"
        className="mx-auto h-auto max-w-full border-2 border-black"
      />
      <h4 className="font-neo mt-2 text-black">{data.timestamp}</h4>
    </div>
  );
}
