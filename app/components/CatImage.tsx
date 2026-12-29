import { Loading } from '~/components/Spinner';
import { useState, useEffect } from 'react';

function useCameraImage() {
  const [imageData, setImageData] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [timestamp, setTimestamp] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const fetchImage = async () => {
      try {
        const response = await fetch(
          'https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint/image',
        );
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        const responseData = await response.json();
        const data = JSON.parse(responseData.body);
        if (cancelled) return;
        setImageData(data.image);
        setTimestamp(data.timestamp);
        setIsLoading(false);
      } catch (err) {
        if (cancelled) return;
        setError((err as Error).message || 'An error occurred while loading the image');
        setIsLoading(false);
      }
    };

    void fetchImage();
    return () => {
      cancelled = true;
    };
  }, []);
  return { imageData, isLoading, timestamp, error };
}

const ImageDisplay = () => {
  const { imageData, isLoading, timestamp, error } = useCameraImage();

  // The camera's frames are 4:3, so this holds the same space.
  if (isLoading) {
    return <Loading className="mb-4 aspect-[4/3] w-full border-2 border-black bg-gray-100">Loading photo…</Loading>;
  }

  if (error) {
    return <div className="text-center font-bold text-black">{error}</div>;
  }

  return (
    <div className="mb-4 text-center">
      {imageData && (
        <div>
          <img
            src={`data:image/jpeg;base64,${imageData}`}
            alt="Cat"
            className="mx-auto h-auto max-w-full border-2 border-black"
          />
          <h4 className="font-neo mt-2 text-black">{timestamp}</h4>
        </div>
      )}
    </div>
  );
};

export default ImageDisplay;
