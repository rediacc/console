import { Turnstile } from '@marsidev/react-turnstile';
import { loadRobotCheck } from '@rediacc/shared/security/robot-check-script';
import React, { useEffect, useRef } from 'react';

/** The Turnstile widget, whose `onError` also hears of a blocked script. */
const RobotWidget: React.FC<React.ComponentProps<typeof Turnstile>> = (props) => {
  const failed = useRef(props.onError);
  failed.current = props.onError;
  useEffect(() => loadRobotCheck(() => failed.current?.('script')), []);
  return <Turnstile {...props} injectScript={false} />;
};

export default RobotWidget;
