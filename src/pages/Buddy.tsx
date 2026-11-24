import { useParams } from 'react-router-dom';
import { BuddyScreen } from '../components/buddy/BuddyScreen';

/** Public `/buddy/:token`: weekly progress someone chose to share. */
export function Buddy() {
  const { token = '' } = useParams();
  return <BuddyScreen key={token} token={token} />;
}
