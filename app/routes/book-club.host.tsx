import BookClubPage from '~/features/book-club/components/book-club-page';
export { meta, headers } from './book-club';
export default function HostPage() {
  return <BookClubPage host />;
}
