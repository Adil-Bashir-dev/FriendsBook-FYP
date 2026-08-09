import { useSelector } from 'react-redux';
import AboutSection from '../components/landing/AboutSection';
import CommunitySection from '../components/landing/CommunitySection';
import CTASection from '../components/landing/CTASection';
import FeatureSection from '../components/landing/FeatureSection';
import HeroSection from '../components/landing/HeroSection';
import LandingFooter from '../components/landing/LandingFooter';
import LandingNavbar from '../components/landing/LandingNavbar';
import '../components/landing/landing.css';

function HomePage() {
  const { accessToken, user } = useSelector((state) => state.auth);
  const isAuthenticated = Boolean(accessToken);

  return (
    <div className="fb-landing min-h-screen">
      <LandingNavbar isAuthenticated={isAuthenticated} />
      <main>
        <HeroSection
          isAuthenticated={isAuthenticated}
          userName={user?.fullName}
        />
        <FeatureSection />
        <CommunitySection />
        <AboutSection />
        <CTASection isAuthenticated={isAuthenticated} />
      </main>
      <LandingFooter />
    </div>
  );
}

export default HomePage;
